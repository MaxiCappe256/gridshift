import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { hashSync } from 'bcrypt';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppointmentsController } from 'src/appointments/appointments.controller';
import { AppointmentsService } from 'src/appointments/appointments.service';
import { Appointment } from 'src/appointments/entities/appointment.entity';
import { AuthController } from 'src/auth/auth.controller';
import { AuthService } from 'src/auth/auth.service';
import { User } from 'src/auth/entities/user.entity';
import { JwtStrategy } from 'src/auth/strategy/jwt.strategy';
import { ClientsController } from 'src/clients/clients.controller';
import { ClientsService } from 'src/clients/clients.service';
import { Client } from 'src/clients/entities/client.entity';
import { Payment } from 'src/payments/entities/payment.entity';
import { PaymentsController } from 'src/payments/payments.controller';
import { PaymentsService } from 'src/payments/payments.service';
import { Plan } from 'src/plans/entities/plan.entity';
import { PlansController } from 'src/plans/plans.controller';
import { PlansService } from 'src/plans/plans.service';

// Do not import AppModule: its startup runs DDL and starts the scheduler.
describe('Legacy HTTP contract', () => {
  const credentials = { email: 'admin@example.org', password: 'test-only' };
  const admin = {
    id: randomUUID(),
    email: credentials.email,
    roles: ['admin'],
    fullName: 'Test Admin',
    password: hashSync(credentials.password, 4),
    isActive: true,
  };
  const first = { id: 1, name: 'Ana', surname: 'Test', planAmount: 25000 };
  const second = { ...first, id: 2, name: 'Ben', planAmount: 50000 };
  const slot = { id: 1, day: 'LUNES', hour: '07:00:00' };
  const debt = {
    id: randomUUID(),
    client: first,
    amount: '100.00',
    isPaid: false,
    month: 1,
    year: 2025,
  };
  const update = {
    update: jest.fn().mockReturnThis(),
    set: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    execute: () => ({ affected: 1 }),
  };
  const query = {
    leftJoinAndSelect: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    addOrderBy: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    offset: jest.fn().mockReturnThis(),
    getManyAndCount: () => [[debt], 2],
  };
  const appointments = {
    findOne: jest.fn(),
    save: jest.fn((value: Appointment) => value),
  };
  const payments = {
    find: () => [debt, { ...debt, client: second }],
    createQueryBuilder: () => query,
    findOneBy: jest.fn(),
    save: jest.fn((value: Payment) => value),
  };
  const plan = { id: 1, price: 25000, code: 'basico' };
  const plans = {
    query: jest.fn(),
    count: () => 1,
    find: () => [plan],
    findOneBy: () => ({ ...plan }),
    save: (value: Plan) => value,
  };
  const clients = {
    find: () => [first, second],
    findOne: () => second,
    findOneBy: () => null,
    createQueryBuilder: () => update,
  };

  let app: INestApplication<App>;
  let http: ReturnType<typeof request>;
  let authorization: string;
  const originalSecret = process.env.JWT_SECRET;
  beforeAll(async () => {
    process.env.JWT_SECRET = randomUUID();
    const module = await Test.createTestingModule({
      imports: [JwtModule.register({ secret: process.env.JWT_SECRET })],
      controllers: [
        AuthController,
        ClientsController,
        AppointmentsController,
        PlansController,
        PaymentsController,
      ],
      providers: [
        AuthService,
        JwtStrategy,
        ClientsService,
        AppointmentsService,
        PlansService,
        PaymentsService,
        {
          provide: getRepositoryToken(User),
          useValue: { findOne: () => ({ ...admin }) },
        },
        { provide: getRepositoryToken(Client), useValue: clients },
        { provide: getRepositoryToken(Appointment), useValue: appointments },
        { provide: getRepositoryToken(Payment), useValue: payments },
        { provide: getRepositoryToken(Plan), useValue: plans },
      ],
    }).compile();
    app = module.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true }));
    await app.init();
    http = request(app.getHttpServer());
    const login = await http.post('/auth/login').send(credentials).expect(201);
    expect(login.body).not.toHaveProperty('password');
    authorization = 'Bearer ' + login.body.token;
  });

  afterEach(() => {
    admin.isActive = true;
    admin.roles = ['admin'];
    jest.restoreAllMocks();
    jest.clearAllMocks();
  });

  afterAll(async () => {
    if (originalSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalSecret;
    await app?.close();
  });

  it('checks password, session, active status and current privileges', async () => {
    await http
      .post('/auth/login')
      .send({ ...credentials, password: 'bad-password' })
      .expect(401);
    await http.get('/clients').expect(401);
    admin.roles = ['user'];
    await http.get('/clients').set('Authorization', authorization).expect(403);
    admin.isActive = false;
    await http.get('/clients').set('Authorization', authorization).expect(401);
  });

  it('returns the existing missing-client message array', async () => {
    const result = await http
      .get('/clients/99')
      .set('Authorization', authorization)
      .expect(404);
    expect(result.body.message).toEqual(['El cliente no existe']);
  });

  it('counts and updates clients by the previous plan price', async () => {
    await http
      .get('/plans')
      .set('Authorization', authorization)
      .expect(200, [{ ...plan, clientCount: 1 }]);
    await http
      .patch('/plans/1')
      .set('Authorization', authorization)
      .send({ price: 30000 })
      .expect(200, { ...plan, price: 30000, updatedClientsCount: 1 });
    expect(update.set).toHaveBeenCalledWith({ planAmount: 30000 });
    expect(update.where).toHaveBeenCalledWith(expect.any(String), {
      oldPrice: 25000,
    });
  });

  it('keeps client amounts when propagation is disabled', async () => {
    await http
      .patch('/plans/1')
      .set('Authorization', authorization)
      .send({ price: 30000, updateExistingClients: false })
      .expect(200, { ...plan, price: 30000, updatedClientsCount: 0 });
    expect(update.update).not.toHaveBeenCalled();
  });

  it('adds a member to an existing weekly slot only once', async () => {
    const group = { ...slot, clients: [first] };
    appointments.findOne.mockResolvedValue(group);
    const join = () =>
      http
        .post('/appointments')
        .set('Authorization', authorization)
        .send({ day: slot.day, hour: slot.hour, clientId: second.id });
    await join().expect(201, { ...slot, clients: [first, second] });
    await join().expect(400);
    expect(appointments.save).toHaveBeenCalledTimes(1);
  });

  it('rejects moving a group onto an occupied slot', async () => {
    appointments.findOne
      .mockResolvedValueOnce(slot)
      .mockResolvedValueOnce({ id: 2 });
    await http
      .patch('/appointments/1')
      .set('Authorization', authorization)
      .send({ day: 'MARTES' })
      .expect(400);
    expect(appointments.save).not.toHaveBeenCalled();
  });

  it.each([
    [15, 100],
    [16, 110],
    [21, 110],
    [22, 115],
  ])(
    'uses day %i for surcharges, but never filters the global totals',
    async (day, amount) => {
      jest.spyOn(Date.prototype, 'getDate').mockReturnValue(day);
      await http
        .get('/payments/dashboard/debts?term=ana&page=2&limit=1')
        .set('Authorization', authorization)
        .expect(200, {
          totalAmount: amount * 2,
          totalDebtors: 2,
          totalPages: 2,
          currentPage: 2,
          debtorsDetail: [{ ...debt, amountWithInterest: amount }],
        });
      expect(query.andWhere).toHaveBeenCalledWith(expect.any(String), {
        term: '%ana%',
      });
      expect(query.offset).toHaveBeenCalledWith(1);
    },
  );

  it('records the payment date and rejects a second settlement', async () => {
    payments.findOneBy.mockResolvedValue({ ...debt });
    const pay = () =>
      http
        .patch('/payments/' + debt.id + '/pay')
        .set('Authorization', authorization);
    const result = await pay().expect(200);
    expect(result.body).toMatchObject({
      isPaid: true,
      amount: '100.00',
      paymentDate: expect.any(String),
    });
    await pay().expect(400);
    expect(payments.save).toHaveBeenCalledTimes(1);
  });
});
