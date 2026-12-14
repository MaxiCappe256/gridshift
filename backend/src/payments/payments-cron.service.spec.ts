import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Client } from '../clients/entities/client.entity';
import { Payment } from './entities/payment.entity';
import { PaymentsCronService } from './payments-cron.service';

it('creates one unpaid charge per current client at their individual plan amount', async () => {
  const clients = [
    { id: 1, planAmount: 25000 },
    { id: 2, planAmount: 50000 },
  ];
  const save = jest.fn();
  const module = await Test.createTestingModule({
    providers: [
      PaymentsCronService,
      {
        provide: getRepositoryToken(Client),
        useValue: { find: () => clients },
      },
      { provide: getRepositoryToken(Payment), useValue: { save } },
    ],
  }).compile();
  jest.useFakeTimers({ now: new Date(2026, 0, 1) });
  try {
    await module.get(PaymentsCronService).handleMonthlyPayments();
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith(
      clients.map((client) => ({
        client,
        amount: client.planAmount,
        month: 1,
        year: 2026,
        isPaid: false,
      })),
    );
  } finally {
    jest.useRealTimers();
    await module.close();
  }
});
