import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import {
  listenForPush,
  setPushUser,
  signOut,
} from "./push";

const mocks = vi.hoisted(() => ({
  events: {} as Record<string, (data: unknown) => void>,
  os: "ios",
  development: false,
  rpc: vi.fn(),
  installation: vi.fn(),
  check: vi.fn(),
  request: vi.fn(),
  register: vi.fn(),
  channel: vi.fn(),
  logout: vi.fn(),
  clear: vi.fn(),
}));

const installationId =
  "12345678-1234-4234-8234-123456789abc";

const apnsToken = "ABCD".repeat(16);
const fcmToken = "CaseSensitiveFCMToken123456789";

vi.mock("./platform", () => ({
  native: true,
  get platform() {
    return mocks.os;
  },
  mobile: {
    installation: mocks.installation,
  },
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: mocks.rpc,
    auth: { signOut: mocks.logout },
  },
}));

vi.mock("@capacitor/push-notifications", () => ({
  PushNotifications: {
    addListener: async (
      name: string,
      handler: (data: unknown) => void
    ) => {
      mocks.events[name] = handler;
      return {
        remove() {
          delete mocks.events[name];
        },
      };
    },
    createChannel: mocks.channel,
    checkPermissions: mocks.check,
    requestPermissions: mocks.request,
    register: mocks.register,
    removeAllDeliveredNotifications: mocks.clear,
  },
}));

let stop: (() => void) | undefined;

beforeEach(() => {
  vi.useFakeTimers();

  mocks.os = "ios";
  mocks.development = false;

  mocks.rpc.mockResolvedValue({ error: null });

  mocks.installation.mockImplementation(async () => ({
    deviceId: installationId,
    development: mocks.development,
  }));

  mocks.check.mockResolvedValue({ receive: "granted" });
  mocks.request.mockResolvedValue({ receive: "granted" });
  mocks.register.mockResolvedValue(undefined);
  mocks.channel.mockResolvedValue(undefined);
  mocks.clear.mockResolvedValue(undefined);
  mocks.logout.mockResolvedValue({ error: null });
});

afterEach(async () => {
  stop?.();
  stop = undefined;

  await vi.advanceTimersByTimeAsync(0);

  vi.clearAllTimers();
  vi.useRealTimers();
  vi.resetAllMocks();
  vi.restoreAllMocks();
});

async function startRegistration() {
  stop = await listenForPush(vi.fn());
  setPushUser("account-a");
  await vi.advanceTimersByTimeAsync(1);
}

async function receiveToken(value: string) {
  mocks.events.registration({ value });
  await vi.advanceTimersByTimeAsync(1);
}

describe("Direct native push", () => {
  it("registers production APNs tokens", async () => {
    await startRegistration();
    await receiveToken(apnsToken);

    expect(mocks.rpc).toHaveBeenCalledWith(
      "register_native_push",
      {
        p_provider: "apns",
        p_device_token: apnsToken.toLowerCase(),
        p_installation_id: installationId,
        p_environment: "production",
        p_user_id: "account-a",
      }
    );
  });

  it("uses the sandbox for development iOS builds", async () => {
    mocks.development = true;

    await startRegistration();
    await receiveToken(apnsToken);

    expect(mocks.rpc).toHaveBeenCalledWith(
      "register_native_push",
      expect.objectContaining({
        p_provider: "apns",
        p_environment: "sandbox",
      })
    );
  });

  it("preserves FCM token case and Android channels", async () => {
    mocks.os = "android";

    await startRegistration();
    await receiveToken(fcmToken);

    expect(mocks.rpc).toHaveBeenCalledWith(
      "register_native_push",
      {
        p_provider: "fcm",
        p_device_token: fcmToken,
        p_installation_id: installationId,
        p_environment: "production",
        p_user_id: "account-a",
      }
    );

    expect(
      mocks.channel.mock.calls.map(([channel]) => channel.id)
    ).toEqual(["default", "turns"]);
  });

  it("does not request permission again when granted", async () => {
    await startRegistration();

    expect(mocks.request).not.toHaveBeenCalled();
    expect(mocks.register).toHaveBeenCalledOnce();
  });

  it("honours denied permissions", async () => {
    mocks.check.mockResolvedValue({ receive: "denied" });

    await startRegistration();

    expect(mocks.request).not.toHaveBeenCalled();
    expect(mocks.register).not.toHaveBeenCalled();
  });

  it("requests permission when required", async () => {
    mocks.check.mockResolvedValue({ receive: "prompt" });

    await startRegistration();

    expect(mocks.request).toHaveBeenCalledOnce();
    expect(mocks.register).toHaveBeenCalledOnce();
  });

  it("retries temporary registration failures", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});

    mocks.rpc.mockResolvedValueOnce({
      error: new Error("Temporary database failure"),
    });

    await startRegistration();
    await receiveToken(apnsToken);

    await vi.advanceTimersByTimeAsync(5001);

    expect(mocks.register).toHaveBeenCalledTimes(2);
  });

  it("does not register an obsolete account", async () => {
    let finish!: (value: {
      deviceId: string;
      development: boolean;
    }) => void;

    mocks.installation.mockImplementationOnce(
      () => new Promise(resolve => {
        finish = resolve;
      })
    );

    await startRegistration();
    await receiveToken(apnsToken);

    setPushUser(null);

    finish({
      deviceId: installationId,
      development: false,
    });

    await vi.advanceTimersByTimeAsync(1);

    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("unregisters the installation before signing out", async () => {
    await startRegistration();
    await receiveToken(apnsToken);

    await signOut();

    expect(mocks.rpc).toHaveBeenLastCalledWith(
      "unregister_native_push",
      { p_installation_id: installationId, p_user_id: "account-a" }
    );

    expect(mocks.clear).toHaveBeenCalledOnce();
    expect(mocks.logout).toHaveBeenCalledOnce();
  });

  it("blocks logout when device unregistration fails", async () => {
    await startRegistration();
    await receiveToken(apnsToken);

    mocks.rpc.mockResolvedValueOnce({
      error: new Error("Offline"),
    });

    await expect(signOut()).rejects.toThrow("Offline");

    expect(mocks.logout).not.toHaveBeenCalled();
  });
});
