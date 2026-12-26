type RpcResponse = { data: unknown; error: { code?: string; message: string } | null };

/** A Supabase client that records its RPC calls and fails on an unexpected one. */
export function fakeSupabaseClient(handlers: Record<string, (args?: Record<string, unknown>) => RpcResponse>) {
  const calls: Array<{ name: string; args?: Record<string, unknown> }> = [];
  return {
    calls,
    client: {
      rpc: async (name: string, args?: Record<string, unknown>): Promise<RpcResponse> => {
        calls.push({ name, args });
        const handler = handlers[name];
        if (!handler) throw new Error(`unexpected rpc call: ${name}`);
        return handler(args);
      },
    },
  };
}
