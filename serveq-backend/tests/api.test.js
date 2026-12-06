const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const crypto = require('node:crypto');

// Ensure deterministic test-mode env vars before loading app/config
process.env.SUPABASE_URL = process.env.SUPABASE_URL || 'https://example.supabase.co';
process.env.SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || 'test-anon-key';
process.env.RAZORPAY_KEY_ID = 'rzp_test_serveq123456';
process.env.RAZORPAY_KEY_SECRET = 'test_razorpay_key_secret';
process.env.RAZORPAY_WEBHOOK_SECRET = 'test_razorpay_webhook_secret';

const supabase = require('../src/config/supabase');
const app = require('../src/index');

let server;
let baseUrl;
let mockState;

function createQueryBuilder(table) {
  const ctx = {
    table,
    op: 'select',
    filters: [],
    payload: null,
  };

  const builder = {
    select() {
      return builder;
    },
    insert(data) {
      ctx.op = 'insert';
      ctx.payload = data;
      return builder;
    },
    update(data) {
      ctx.op = 'update';
      ctx.payload = data;
      return builder;
    },
    delete() {
      ctx.op = 'delete';
      return builder;
    },
    eq(col, val) {
      ctx.filters.push({ type: 'eq', col, val });
      return builder;
    },
    in(col, vals) {
      ctx.filters.push({ type: 'in', col, vals });
      return builder;
    },
    limit() {
      return builder;
    },
    order() {
      return builder;
    },
    single() {
      return execute(true);
    },
    maybeSingle() {
      return execute(true);
    },
    then(resolve, reject) {
      return execute(false).then(resolve, reject);
    },
  };

  async function execute(expectSingle) {
    if (table === 'restaurants') {
      const rest = mockState.restaurant;
      return { data: expectSingle ? rest : [rest], error: null };
    }

    if (table === 'menu_items') {
      const inFilter = ctx.filters.find((f) => f.type === 'in' && f.col === 'id');
      const items = inFilter
        ? mockState.menuItems.filter((m) => inFilter.vals.includes(m.id))
        : mockState.menuItems;
      return { data: items, error: null };
    }

    if (table === 'orders') {
      if (ctx.op === 'insert') {
        const created = { id: 'order-uuid-1', ...ctx.payload };
        mockState.orders.push(created);
        return { data: created, error: null };
      }
      if (ctx.op === 'update') {
        mockState.orderUpdates.push({ payload: ctx.payload, filters: ctx.filters });
        const target = mockState.orders[0] || { id: 'order-uuid-1' };
        Object.assign(target, ctx.payload);
        return { data: expectSingle ? target : [target], error: null };
      }
      const found = mockState.orders[0] || null;
      return { data: expectSingle ? found : mockState.orders, error: null };
    }

    if (table === 'order_items') {
      if (ctx.op === 'insert') {
        mockState.orderItems.push(...ctx.payload);
        return { data: ctx.payload, error: null };
      }
      return { data: mockState.orderItems, error: null };
    }

    if (table === 'transactions') {
      if (ctx.op === 'insert') {
        mockState.transactions.push(ctx.payload);
        return { data: [ctx.payload], error: null };
      }
      return { data: expectSingle ? null : mockState.transactions, error: null };
    }

    return { data: expectSingle ? null : [], error: null };
  }

  return builder;
}

describe('QRAVE / ServeQ Backend API Tests', () => {
  before(async () => {
    supabase.from = (table) => createQueryBuilder(table);
    supabase.rpc = async (fnName) => {
      if (fnName === 'get_next_token_number') {
        return { data: 101, error: null };
      }
      return { data: null, error: null };
    };
    supabase.auth.getUser = async (token) => {
      if (token === 'valid-test-jwt') {
        return { data: { user: { id: 'user-1', email: 'owner@qravee.me' } }, error: null };
      }
      return { data: { user: null }, error: { message: 'Invalid token' } };
    };

    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    baseUrl = `http://127.0.0.1:${port}`;
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  beforeEach(() => {
    mockState = {
      restaurant: {
        id: 'rest-uuid-1',
        name: 'Test Kitchen',
        owner_email: 'owner@qravee.me',
        is_accepting_orders: true,
        default_prep_time: 12,
        razorpay_account_id: 'acc_test_123',
      },
      menuItems: [
        { id: 'item-1', name: 'Masala Dosa', price: 120, is_available: true },
        { id: 'item-2', name: 'Filter Coffee', price: 60, is_available: true },
      ],
      orders: [
        {
          id: 'order-uuid-1',
          restaurant_id: 'rest-uuid-1',
          total_amount: 300,
          payment_status: 'pending',
          razorpay_order_id: 'order_rp_test_1',
          order_items: [{ item_name: 'Masala Dosa', quantity: 2, item_price: 120 }],
        },
      ],
      orderItems: [],
      orderUpdates: [],
      transactions: [],
    };
  });

  it('1. Webhook signature: accepts valid HMAC-SHA256 X-Razorpay-Signature for payment.captured', async () => {
    const payload = JSON.stringify({
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: 'pay_test_001',
            order_id: 'order_rp_test_1',
            amount: 30000,
            currency: 'INR',
            method: 'upi',
          },
        },
      },
    });
    const sig = crypto
      .createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET)
      .update(payload)
      .digest('hex');

    const res = await fetch(`${baseUrl}/api/payments/webhook`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-razorpay-signature': sig,
      },
      body: payload,
    });
    const data = await res.json();

    assert.equal(res.status, 200);
    assert.equal(data.received, true);
    assert.equal(data.event, 'payment.captured');
    assert.equal(mockState.orders[0].payment_status, 'paid');
  });

  it('2. Webhook signature: rejects invalid X-Razorpay-Signature with 400', async () => {
    const payload = JSON.stringify({
      event: 'payment.captured',
      payload: { payment: { entity: { id: 'pay_bad', order_id: 'order_rp_test_1' } } },
    });

    const res = await fetch(`${baseUrl}/api/payments/webhook`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-razorpay-signature': 'deadbeefinvalid',
      },
      body: payload,
    });
    const data = await res.json();

    assert.equal(res.status, 400);
    assert.equal(data.error, 'Invalid webhook signature');
  });

  it('3. Payment verify: validates HMAC-SHA256 checkout signature and rejects mismatch', async () => {
    const validSig = crypto
      .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
      .update('order_rp_test_1|pay_test_002')
      .digest('hex');

    const okRes = await fetch(`${baseUrl}/api/payments/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        razorpay_order_id: 'order_rp_test_1',
        razorpay_payment_id: 'pay_test_002',
        razorpay_signature: validSig,
        order_id: 'order-uuid-1',
      }),
    });
    const okData = await okRes.json();
    assert.equal(okRes.status, 200);
    assert.equal(okData.success, true);

    const badRes = await fetch(`${baseUrl}/api/payments/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        razorpay_order_id: 'order_rp_test_1',
        razorpay_payment_id: 'pay_test_002',
        razorpay_signature: 'tampered_sig',
        order_id: 'order-uuid-1',
      }),
    });
    const badData = await badRes.json();
    assert.equal(badRes.status, 200);
    assert.equal(badData.success, false);
  });

  it('4. Order creation: rejects empty items or invalid payment_type with 400', async () => {
    const res = await fetch(`${baseUrl}/api/orders/checkout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        restaurant_id: 'rest-uuid-1',
        payment_type: 'cash',
        items: [],
      }),
    });
    assert.equal(res.status, 400);

    const badTypeRes = await fetch(`${baseUrl}/api/orders/checkout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        restaurant_id: 'rest-uuid-1',
        payment_type: 'crypto',
        items: [{ menu_item_id: 'item-1', quantity: 1 }],
      }),
    });
    assert.equal(badTypeRes.status, 400);
  });

  it('5. Order creation: computes server-side total and assigns atomic token for cash checkout', async () => {
    const res = await fetch(`${baseUrl}/api/orders/checkout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        restaurant_id: 'rest-uuid-1',
        payment_type: 'cash',
        order_type: 'eat',
        items: [
          { menu_item_id: 'item-1', quantity: 2 },
          { menu_item_id: 'item-2', quantity: 1 },
        ],
      }),
    });
    const data = await res.json();

    assert.equal(res.status, 201);
    assert.equal(data.tokenNumber, 101);
    assert.equal(data.totalAmount, 300);
    assert.equal(data.paymentType, 'cash');
  });

  it('6. Auth middleware: rejects missing/invalid token with 401 and allows valid owner token', async () => {
    const unauthRes = await fetch(`${baseUrl}/api/restaurant/profile`);
    assert.equal(unauthRes.status, 401);

    const invalidRes = await fetch(`${baseUrl}/api/restaurant/profile`, {
      headers: { Authorization: 'Bearer bad-token' },
    });
    assert.equal(invalidRes.status, 401);

    const validRes = await fetch(`${baseUrl}/api/restaurant/profile`, {
      headers: { Authorization: 'Bearer valid-test-jwt' },
    });
    assert.equal(validRes.status, 200);
  });
});
