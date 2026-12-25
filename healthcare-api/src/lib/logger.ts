import { pino, type DestinationStream, type Logger } from "pino";

const SECRET_FIELDS = [
  "password",
  "passwordHash",
  "token",
  "secret",
  "otp",
  "recoveryCode",
  "authorization",
  "cookie",
];

export function createLogger(level: string, destination?: DestinationStream): Logger {
  const options = {
    level,
    redact: {
      paths: [
        ...SECRET_FIELDS.flatMap((field) => [field, `*.${field}`, `*.*.${field}`]),
        'res.headers["set-cookie"]',
      ],
      censor: "[removed]",
    },
  };
  return destination ? pino(options, destination) : pino(options);
}
