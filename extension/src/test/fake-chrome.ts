export type StorageChangeListener = (
  changes: Record<string, chrome.storage.StorageChange>,
  areaName: string,
) => void;

export type RuntimeMessageListener = (
  message: unknown,
  sender: chrome.runtime.MessageSender,
  sendResponse: (response?: unknown) => void,
) => boolean | void;

export interface FakeChrome {
  readonly chrome: typeof chrome;
  readonly storageData: Record<string, unknown>;
  readonly storageListeners: Set<StorageChangeListener>;
  readonly runtimeListeners: Set<RuntimeMessageListener>;
  setStored(items: Record<string, unknown>, areaName?: string): void;
  dispatchMessage(message: unknown): Promise<unknown>;
}

function cloneValue<T>(value: T): T {
  return value === undefined ? value : structuredClone(value);
}

function hasOwn(target: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(target, key);
}

export function createFakeChrome(initial: Record<string, unknown> = {}): FakeChrome {
  const storageData: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(initial)) {
    storageData[key] = cloneValue(value);
  }

  const storageListeners = new Set<StorageChangeListener>();
  const runtimeListeners = new Set<RuntimeMessageListener>();

  const emitChange = (
    changes: Record<string, chrome.storage.StorageChange>,
    areaName: string,
  ): void => {
    for (const listener of [...storageListeners]) {
      listener(cloneValue(changes), areaName);
    }
  };

  const setStored = (
    items: Record<string, unknown>,
    areaName = 'local',
  ): void => {
    const changes: Record<string, chrome.storage.StorageChange> = {};
    for (const [key, value] of Object.entries(items)) {
      changes[key] = hasOwn(storageData, key)
        ? {
            oldValue: cloneValue(storageData[key]),
            newValue: cloneValue(value),
          }
        : { newValue: cloneValue(value) };
      storageData[key] = cloneValue(value);
    }
    emitChange(changes, areaName);
  };

  const get = (
    keys?: string | string[] | Record<string, unknown> | null,
  ): Promise<Record<string, unknown>> => {
    const result: Record<string, unknown> = {};
    if (keys === undefined || keys === null) {
      for (const [key, value] of Object.entries(storageData)) {
        result[key] = cloneValue(value);
      }
      return Promise.resolve(result);
    }
    if (typeof keys === 'string') {
      if (hasOwn(storageData, keys)) {
        result[keys] = cloneValue(storageData[keys]);
      }
      return Promise.resolve(result);
    }
    if (Array.isArray(keys)) {
      for (const key of keys) {
        if (hasOwn(storageData, key)) {
          result[key] = cloneValue(storageData[key]);
        }
      }
      return Promise.resolve(result);
    }
    for (const [key, fallback] of Object.entries(keys)) {
      result[key] = hasOwn(storageData, key)
        ? cloneValue(storageData[key])
        : cloneValue(fallback);
    }
    return Promise.resolve(result);
  };

  const set = (items: Record<string, unknown>): Promise<void> => {
    setStored(items);
    return Promise.resolve();
  };

  const onChanged = {
    addListener: (listener: StorageChangeListener): void => {
      storageListeners.add(listener);
    },
    removeListener: (listener: StorageChangeListener): void => {
      storageListeners.delete(listener);
    },
    hasListener: (listener: StorageChangeListener): boolean =>
      storageListeners.has(listener),
    hasListeners: (): boolean => storageListeners.size > 0,
  };

  const onMessage = {
    addListener: (listener: RuntimeMessageListener): void => {
      runtimeListeners.add(listener);
    },
    removeListener: (listener: RuntimeMessageListener): void => {
      runtimeListeners.delete(listener);
    },
    hasListener: (listener: RuntimeMessageListener): boolean =>
      runtimeListeners.has(listener),
    hasListeners: (): boolean => runtimeListeners.size > 0,
  };

  const dispatchMessage = (message: unknown): Promise<unknown> =>
    new Promise((resolve) => {
      let responded = false;
      let asyncResponseExpected = false;
      const sendResponse = (response?: unknown): void => {
        if (responded) {
          return;
        }
        responded = true;
        resolve(response);
      };

      for (const listener of [...runtimeListeners]) {
        const result = listener(
          cloneValue(message),
          {},
          sendResponse,
        );
        if (result === true) {
          asyncResponseExpected = true;
        }
      }

      if (!responded && !asyncResponseExpected) {
        resolve(undefined);
      }
    });

  const chromeApi = {
    storage: {
      local: { get, set },
      onChanged,
    },
    runtime: {
      onMessage,
    },
  } as unknown as typeof chrome;

  return {
    chrome: chromeApi,
    storageData,
    storageListeners,
    runtimeListeners,
    setStored,
    dispatchMessage,
  };
}
