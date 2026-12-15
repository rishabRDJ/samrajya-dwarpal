import 'reflect-metadata';
import { QueryFailedError } from 'typeorm';
import { conflictFieldFrom } from './duplicate-key.js';

function mkDupError(constraint: string): QueryFailedError {
  const err = new QueryFailedError('q', [], new Error('dup'));
  // driverError is typed as `Error` on QueryFailedError. We attach the shape
  // node-postgres actually produces: SQLSTATE 23505 + the offending index
  // name on `constraint`.
  Object.assign(err.driverError, { code: '23505', constraint });
  return err;
}

describe('conflictFieldFrom', () => {
  it('maps UQ_users_username to username', () => {
    expect(conflictFieldFrom(mkDupError('UQ_users_username'))).toBe('username');
  });

  it('maps UQ_users_emailAddress to emailAddress', () => {
    expect(conflictFieldFrom(mkDupError('UQ_users_emailAddress'))).toBe(
      'emailAddress',
    );
  });

  it('maps UQ_users_phoneNumber to phoneNumber', () => {
    expect(conflictFieldFrom(mkDupError('UQ_users_phoneNumber'))).toBe(
      'phoneNumber',
    );
  });

  it('falls back to the detail string when constraint is absent', () => {
    const err = new QueryFailedError('q', [], new Error('dup'));
    Object.assign(err.driverError, {
      code: '23505',
      detail:
        'Key (emailAddress)=(rishab@example.com) already exists on index "UQ_users_emailAddress".',
    });
    expect(conflictFieldFrom(err)).toBe('emailAddress');
  });

  it('returns undefined for an unrecognised index', () => {
    expect(conflictFieldFrom(mkDupError('UQ_users_somethingElse'))).toBeUndefined();
  });

  it('returns undefined when the driver error code is not 23505', () => {
    const err = new QueryFailedError('q', [], new Error('x'));
    Object.assign(err.driverError, { code: '40P01', detail: 'deadlock detected' });
    expect(conflictFieldFrom(err)).toBeUndefined();
  });

  it('returns undefined when the error is not a QueryFailedError', () => {
    expect(conflictFieldFrom(new Error('boom'))).toBeUndefined();
    expect(conflictFieldFrom(null)).toBeUndefined();
    expect(conflictFieldFrom(undefined)).toBeUndefined();
  });
});
