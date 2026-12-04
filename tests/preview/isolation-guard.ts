type GuardState = {
  externalAttempts: string[];
  cspViolations: string[];
  supabaseCalls: number;
};

type XhrOpen = {
  (this: XMLHttpRequest, method: string, url: string | URL): void;
  (
    this: XMLHttpRequest,
    method: string,
    url: string | URL,
    async: boolean,
    username?: string | null,
    password?: string | null,
  ): void;
};

declare global {
  interface Window {
    __AV_PREVIEW_ISOLATION__?: GuardState;
  }
}

/** Instala defensas únicamente cuando el entrypoint aislado las solicita. */
export function installPreviewIsolationGuard(): GuardState {
  const state: GuardState = {
    externalAttempts: [],
    cspViolations: [],
    supabaseCalls: 0,
  };
  window.__AV_PREVIEW_ISOLATION__ = state;

  function notify() {
    window.dispatchEvent(new Event("av-preview-isolation-update"));
    document.documentElement.dataset["previewIsolation"] =
      state.externalAttempts.length + state.cspViolations.length + state.supabaseCalls === 0
        ? "clean"
        : "blocked-attempt";
  }

  function localUrl(value: string | URL | Request): boolean {
    try {
      const raw = value instanceof Request ? value.url : value.toString();
      const url = new URL(raw, window.location.href);
      return (
        url.protocol === "data:" ||
        (url.origin === window.location.origin &&
          (url.protocol === "http:" || url.protocol === "https:" || url.protocol === "blob:"))
      );
    } catch {
      return false;
    }
  }

  function denyExternal(value: string | URL | Request, channel: string) {
    if (localUrl(value)) return;
    const raw = value instanceof Request ? value.url : value.toString();
    state.externalAttempts.push(`${channel}: ${raw}`);
    notify();
    throw new TypeError(`Preview aislado: solicitud externa bloqueada (${channel}).`);
  }

  const nativeFetch = window.fetch.bind(window);
  window.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    denyExternal(input instanceof Request ? input : input.toString(), "fetch");
    return nativeFetch(input, init);
  }) as typeof window.fetch;

  const nativeXhrOpen = XMLHttpRequest.prototype.open;
  const guardedXhrOpen: XhrOpen = function (
    this: XMLHttpRequest,
    method: string,
    url: string | URL,
    async?: boolean,
    username?: string | null,
    password?: string | null,
  ) {
    denyExternal(url, "XMLHttpRequest");
    if (async === undefined) return nativeXhrOpen.call(this, method, url, true);
    return nativeXhrOpen.call(this, method, url, async, username, password);
  };
  XMLHttpRequest.prototype.open = guardedXhrOpen;

  const NativeWebSocket = window.WebSocket;
  window.WebSocket = new Proxy(NativeWebSocket, {
    construct(target, args: ConstructorParameters<typeof WebSocket>, newTarget) {
      denyExternal(args[0], "WebSocket");
      return Reflect.construct(target, args, newTarget) as WebSocket;
    },
  });

  if (typeof window.EventSource === "function") {
    const NativeEventSource = window.EventSource;
    window.EventSource = new Proxy(NativeEventSource, {
      construct(target, args: ConstructorParameters<typeof EventSource>, newTarget) {
        denyExternal(args[0], "EventSource");
        return Reflect.construct(target, args, newTarget) as EventSource;
      },
    });
  }

  window.addEventListener("securitypolicyviolation", (event) => {
    const blocked = event.blockedURI;
    if (blocked && blocked !== "inline" && blocked !== "eval") {
      state.cspViolations.push(`${event.violatedDirective}: ${blocked}`);
      notify();
    }
  });

  notify();
  return state;
}
