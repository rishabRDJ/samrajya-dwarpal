import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Params } from 'nestjs-pino';

export interface BuildPinoOptionsInput {
  appEnv: string;
  logLevel?: string;
  destination?: unknown;
}

const REQUEST_ID_REGEX = /^[A-Za-z0-9-]{8,64}$/;

const SILENCED_PATHS = new Set(['/health', '/']);

const REDACTION_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'res.headers["set-cookie"]',
  '*.password',
  '*.currentPassword',
  '*.newPassword',
  '*.passwordHash',
  '*.refreshToken',
  '*.accessToken',
  '*.tokenHash',
  'password',
  'currentPassword',
  'newPassword',
  'passwordHash',
  'refreshToken',
  'accessToken',
  'tokenHash',
];

function pickHeader(req: IncomingMessage, name: string): string | undefined {
  const raw = req.headers[name];
  return Array.isArray(raw) ? raw[0] : raw;
}

export function buildPinoOptions(input: BuildPinoOptionsInput): Params {
  const level = input.logLevel ?? 'info';
  const isLocal = input.appEnv === 'local';

  const pinoHttp: Params['pinoHttp'] = {
    level,
    base: { service: 'dwarpal', env: input.appEnv },
    genReqId: (req: IncomingMessage, res: ServerResponse) => {
      const incoming = pickHeader(req, 'x-request-id');
      const id =
        typeof incoming === 'string' && REQUEST_ID_REGEX.test(incoming)
          ? incoming
          : randomUUID();
      res.setHeader('x-request-id', id);
      return id;
    },
    customAttributeKeys: {
      reqId: 'reqId',
    },
    customLogLevel: (_req, res, err) => {
      if (err || res.statusCode >= 500) return 'error';
      if (res.statusCode >= 400) return 'warn';
      return 'info';
    },
    serializers: {
      req: (req: IncomingMessage & { url?: string; id?: unknown }) => {
        const pathOnly =
          typeof req.url === 'string' ? req.url.split('?')[0] : req.url;
        return {
          id: req.id,
          method: req.method,
          url: pathOnly,
        };
      },
      res: (res: ServerResponse) => ({ statusCode: res.statusCode }),
    },
    autoLogging: {
      ignore: (req: IncomingMessage) => {
        const url = typeof req.url === 'string' ? req.url.split('?')[0] : '';
        return SILENCED_PATHS.has(url);
      },
    },
    redact: {
      paths: REDACTION_PATHS,
      censor: '[REDACTED]',
      remove: false,
    },
    ...(isLocal
      ? {
          transport: {
            target: 'pino-pretty',
            options: {
              singleLine: true,
              translateTime: 'SYS:HH:MM:ss.l',
              colorize: true,
            },
          },
        }
      : {}),
  };

  if (input.destination) {
    return {
      pinoHttp: [
        pinoHttp,
        input.destination as Parameters<typeof import('pino')>[1],
      ] as unknown as Params['pinoHttp'],
    };
  }

  return { pinoHttp };
}

// Exported for tests that need to assert the regex independently.
export { REQUEST_ID_REGEX, SILENCED_PATHS, REDACTION_PATHS };
