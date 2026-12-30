export interface ServiceToken<T> {
  readonly key: symbol;
  readonly description: string;
  readonly _type?: T;
}

export function createServiceToken<T>(description: string): ServiceToken<T> {
  return { key: Symbol(description), description };
}

export class ServiceContainer {
  private readonly factories = new Map<symbol, () => unknown>();
  private readonly singletons = new Map<symbol, unknown>();

  constructor(private readonly parent?: ServiceContainer) {}

  register<T>(token: ServiceToken<T>, factory: () => T): this {
    this.factories.set(token.key, factory);
    this.singletons.delete(token.key);
    return this;
  }

  override<T>(token: ServiceToken<T>, instance: T): this {
    this.singletons.set(token.key, instance);
    return this;
  }

  resolve<T>(token: ServiceToken<T>): T {
    if (this.singletons.has(token.key)) {
      return this.singletons.get(token.key) as T;
    }
    const factory = this.factories.get(token.key);
    if (factory) {
      const value = factory() as T;
      this.singletons.set(token.key, value);
      return value;
    }
    if (this.parent) {
      return this.parent.resolve(token);
    }
    throw new Error(`No provider registered for service token "${token.description}"`);
  }

  createChild(): ServiceContainer {
    return new ServiceContainer(this);
  }
}
