// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { UnrecoverableError, type Job } from 'bullmq'
import { ScheduledSendWorker } from './scheduled-send.worker.js'
import type { PrismaService } from '../core/prisma.service.js'
import type { QueueService } from './queue.service.js'
import type { MailSenderPort, ScheduledSendJobData } from './types.js'

/**
 * Testy logiki workera schedulera. Skupiamy się na naprawach z audytu:
 * atomowy claim (warunkowy updateMany), retry z limitem, oznaczanie 'error',
 * cofanie 'sending'->'pending', odzyskiwanie wiszących przy starcie.
 *
 * Prisma i kolejka są zamockowane — testujemy reguły, nie I/O.
 */

interface PrismaMock {
  scheduledMessage: {
    updateMany: ReturnType<typeof vi.fn>
    findFirst: ReturnType<typeof vi.fn>
    findMany: ReturnType<typeof vi.fn>
    update: ReturnType<typeof vi.fn>
  }
}

function makePrisma(): PrismaMock {
  return {
    scheduledMessage: {
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      findFirst: vi.fn(),
      findMany: vi.fn().mockResolvedValue([]),
      update: vi.fn(),
    },
  }
}

function makeQueue(): Pick<QueueService, 'enqueueScheduledSend'> {
  return { enqueueScheduledSend: vi.fn().mockResolvedValue(true) }
}

function makeJob(data: ScheduledSendJobData): Job<ScheduledSendJobData> {
  return { id: `sched:${data.scheduledMessageId}`, data, attemptsMade: 0 } as unknown as Job<ScheduledSendJobData>
}

/** Dostęp do prywatnych metod do testów jednostkowych. */
type WorkerInternals = {
  process(job: Job<ScheduledSendJobData>): Promise<void>
  recoverStuckSending(): Promise<void>
}

function makeWorker(
  prisma: PrismaMock,
  queue: Pick<QueueService, 'enqueueScheduledSend'>,
  sender?: MailSenderPort,
): ScheduledSendWorker & WorkerInternals {
  return new ScheduledSendWorker(
    prisma as unknown as PrismaService,
    queue as unknown as QueueService,
    sender,
  ) as unknown as ScheduledSendWorker & WorkerInternals
}

const MSG = {
  id: 'm1',
  tenantId: 't1',
  userId: 'u1',
  accountId: 'a1',
  payload: { subject: 'Cześć' },
  status: 'sending',
  attempts: 0,
  sendAt: new Date(),
  createdAt: new Date(),
}

describe('ScheduledSendWorker.process — atomowy claim', () => {
  let prisma: PrismaMock
  let queue: Pick<QueueService, 'enqueueScheduledSend'>

  beforeEach(() => {
    prisma = makePrisma()
    queue = makeQueue()
  })

  it('gdy claim zwraca 0 wierszy (zajęty/anulowany) — nie wysyła', async () => {
    prisma.scheduledMessage.updateMany.mockResolvedValueOnce({ count: 0 })
    const sender: MailSenderPort = { sendScheduled: vi.fn().mockResolvedValue(undefined) }
    const worker = makeWorker(prisma, queue, sender)

    await worker.process(makeJob({ scheduledMessageId: 'm1', tenantId: 't1' }))

    expect(sender.sendScheduled).not.toHaveBeenCalled()
    expect(prisma.scheduledMessage.findFirst).not.toHaveBeenCalled()
  })

  it('claim jest scopowany po tenantId i wymaga status=pending', async () => {
    prisma.scheduledMessage.findFirst.mockResolvedValue(MSG)
    const sender: MailSenderPort = { sendScheduled: vi.fn().mockResolvedValue(undefined) }
    const worker = makeWorker(prisma, queue, sender)

    await worker.process(makeJob({ scheduledMessageId: 'm1', tenantId: 't1' }))

    const claimCall = prisma.scheduledMessage.updateMany.mock.calls[0][0]
    expect(claimCall.where).toMatchObject({ id: 'm1', tenantId: 't1', status: 'pending' })
    expect(claimCall.data).toMatchObject({ status: 'sending' })
  })

  it('przy sukcesie oznacza sent i woła port wysyłki z danymi konta', async () => {
    prisma.scheduledMessage.findFirst.mockResolvedValue(MSG)
    const sender: MailSenderPort = { sendScheduled: vi.fn().mockResolvedValue(undefined) }
    const worker = makeWorker(prisma, queue, sender)

    await worker.process(makeJob({ scheduledMessageId: 'm1', tenantId: 't1' }))

    expect(sender.sendScheduled).toHaveBeenCalledWith({
      tenantId: 't1',
      userId: 'u1',
      accountId: 'a1',
      payload: MSG.payload,
    })
    const sentCall = prisma.scheduledMessage.updateMany.mock.calls.find(
      (c) => c[0].data?.status === 'sent',
    )
    expect(sentCall).toBeTruthy()
    expect(sentCall![0].where).toMatchObject({ tenantId: 't1', status: 'sending' })
  })
})

describe('ScheduledSendWorker.process — retry i limit prób', () => {
  let prisma: PrismaMock
  let queue: Pick<QueueService, 'enqueueScheduledSend'>

  beforeEach(() => {
    prisma = makePrisma()
    queue = makeQueue()
  })

  it('błąd przy pierwszej próbie: cofa sending->pending i rzuca (do ponowienia)', async () => {
    prisma.scheduledMessage.findFirst.mockResolvedValue(MSG)
    prisma.scheduledMessage.update.mockResolvedValue({ attempts: 1 })
    const sender: MailSenderPort = {
      sendScheduled: vi.fn().mockRejectedValue(new Error('SMTP timeout')),
    }
    const worker = makeWorker(prisma, queue, sender)

    await expect(
      worker.process(makeJob({ scheduledMessageId: 'm1', tenantId: 't1' })),
    ).rejects.toThrow(/ponowienie/)

    // Nie powinno być UnrecoverableError (jeszcze są próby).
    const revert = prisma.scheduledMessage.updateMany.mock.calls.find(
      (c) => c[0].data?.status === 'pending' && c[0].where?.status === 'sending',
    )
    expect(revert).toBeTruthy()
  })

  it('po wyczerpaniu limitu: oznacza error i rzuca UnrecoverableError', async () => {
    prisma.scheduledMessage.findFirst.mockResolvedValue(MSG)
    prisma.scheduledMessage.update.mockResolvedValue({ attempts: 3 })
    const sender: MailSenderPort = {
      sendScheduled: vi.fn().mockRejectedValue(new Error('SMTP 550')),
    }
    const worker = makeWorker(prisma, queue, sender)

    await expect(
      worker.process(makeJob({ scheduledMessageId: 'm1', tenantId: 't1' })),
    ).rejects.toBeInstanceOf(UnrecoverableError)

    const errCall = prisma.scheduledMessage.updateMany.mock.calls.find(
      (c) => c[0].data?.status === 'error',
    )
    expect(errCall).toBeTruthy()
    expect(errCall![0].where).toMatchObject({ tenantId: 't1' })
  })

  it('brak portu wysyłki: cofa do pending i rzuca (błąd konfiguracji, nie spala próby)', async () => {
    prisma.scheduledMessage.findFirst.mockResolvedValue(MSG)
    const worker = makeWorker(prisma, queue, undefined)

    await expect(
      worker.process(makeJob({ scheduledMessageId: 'm1', tenantId: 't1' })),
    ).rejects.toThrow(/MAIL_SENDER_PORT/)

    expect(prisma.scheduledMessage.update).not.toHaveBeenCalled()
    const revert = prisma.scheduledMessage.updateMany.mock.calls.find(
      (c) => c[0].data?.status === 'pending',
    )
    expect(revert).toBeTruthy()
  })
})

describe('ScheduledSendWorker.recoverStuckSending — odzyskiwanie po crashu', () => {
  it('resetuje sending->pending i ponownie kolejkuje wiszące', async () => {
    const prisma = makePrisma()
    prisma.scheduledMessage.findMany.mockResolvedValue([
      { id: 'm1', tenantId: 't1' },
      { id: 'm2', tenantId: 't2' },
    ])
    const queue = makeQueue()
    const worker = makeWorker(prisma, queue)

    await worker.recoverStuckSending()

    const reset = prisma.scheduledMessage.updateMany.mock.calls.find(
      (c) => c[0].where?.status === 'sending' && c[0].data?.status === 'pending',
    )
    expect(reset).toBeTruthy()
    expect(queue.enqueueScheduledSend).toHaveBeenCalledTimes(2)
    expect(queue.enqueueScheduledSend).toHaveBeenCalledWith('m1', 't1', expect.any(Date))
    expect(queue.enqueueScheduledSend).toHaveBeenCalledWith('m2', 't2', expect.any(Date))
  })

  it('brak wiszących — nic nie robi', async () => {
    const prisma = makePrisma()
    prisma.scheduledMessage.findMany.mockResolvedValue([])
    const queue = makeQueue()
    const worker = makeWorker(prisma, queue)

    await worker.recoverStuckSending()

    expect(prisma.scheduledMessage.updateMany).not.toHaveBeenCalled()
    expect(queue.enqueueScheduledSend).not.toHaveBeenCalled()
  })
})
