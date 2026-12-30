import { z, type ZodType } from 'zod';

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
  number: () => z.number(),
  boolean: () => z.boolean(),
  unknown: () => z.unknown(),
  enumOf: <const T extends [string, ...string[]]>(values: T) => z.enum(values),
  array: <T extends ZodType>(item: T) => z.array(item),
  record: <T extends ZodType>(value: T) => z.record(z.string(), value),
  object: <T extends z.ZodRawShape>(shape: T) => z.object(shape),
  optional: <T extends ZodType>(inner: T) => inner.optional(),
  nullable: <T extends ZodType>(inner: T) => inner.nullable(),
  wrap
};
