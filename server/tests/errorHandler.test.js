const errorHandler = require('../src/middleware/errorHandler');
const ApiError = require('../src/utils/ApiError');

const run = (err) => {
  const res = { status: jest.fn().mockReturnThis(), json: jest.fn() };
  errorHandler(err, {}, res, jest.fn());
  return { status: res.status.mock.calls[0][0], body: res.json.mock.calls[0][0] };
};

describe('errorHandler', () => {
  it('formats ApiError', () => {
    const { status, body } = run(new ApiError(404, 'Nope'));
    expect(status).toBe(404);
    expect(body).toEqual({ success: false, message: 'Nope', errors: [] });
  });

  it('maps CastError to 400', () => {
    const { status } = run({ name: 'CastError', path: '_id' });
    expect(status).toBe(400);
  });

  it('maps Mongoose ValidationError to 400 with field errors', () => {
    const { status, body } = run({
      name: 'ValidationError',
      errors: { name: { path: 'name', message: 'Name is required' } },
    });
    expect(status).toBe(400);
    expect(body.errors).toEqual([{ field: 'name', message: 'Name is required' }]);
  });

  it('maps duplicate key to 409', () => {
    const { status, body } = run({ code: 11000, keyPattern: { url: 1 } });
    expect(status).toBe(409);
    expect(body.message).toMatch(/url/);
  });

  it('maps oversized body to 413', () => {
    expect(run({ type: 'entity.too.large' }).status).toBe(413);
  });

  it('hides details of unexpected errors in production', () => {
    process.env.NODE_ENV = 'production';
    const { status, body } = run(new Error('secret db password'));
    process.env.NODE_ENV = 'test';
    expect(status).toBe(500);
    expect(body.message).toBe('Internal server error');
  });

  it('shows the message of unexpected errors outside production', () => {
    expect(run(new Error('debug me')).body.message).toBe('debug me');
  });
});
