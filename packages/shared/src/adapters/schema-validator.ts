import { type ZodType, z } from 'zod';

export interface SchemaValidator<T> {
  parse(input: unknown): T;
  safeParse(input: unknown): { ok: true; data: T } | { ok: false; error: string };
}

function wrap<T>(schema: ZodType<T>): SchemaValidator<T> {
  return {
    parse(input: unknown): T {
      return schema.parse(input);
    },
    safeParse(input: unknown) {
      const result = schema.safeParse(input);
      if (result.success) {
        return { ok: true, data: result.data };
      }
      return {
        ok: false,
        error: result.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')
      };
    }
  };
}

export const v = {
  string: () => z.string(),
  text: () => z.string().trim().min(1, 'must not be empty'),
  webAddress: () =>
    z
      .string()
      .url()
      .regex(/^https?:[/]{2}/i, 'must start with http:// or https://'),
  number: () => z.number(),
  boolean: () => z.boolean(),
  unknown: () => z.unknown(),
  enumOf: <const T extends readonly [string, ...string[]]>(values: T) => z.enum(values),
  array: <T extends ZodType>(item: T) => z.array(item),
  record: <T extends ZodType>(value: T) => z.record(z.string(), value),
  object: <T extends z.ZodRawShape>(shape: T) => z.object(shape),
  strictObject: <T extends z.ZodRawShape>(shape: T) => z.strictObject(shape),
  optional: <T extends ZodType>(inner: T) => inner.optional(),
  nullable: <T extends ZodType>(inner: T) => inner.nullable(),
  wrap
};
