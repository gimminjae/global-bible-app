// Deno Edge cannot load the Node native addon. Keep PHC strings interoperable.
import { argon2id, argon2Verify } from "hash-wasm";

export function hash(
  password: string,
  options: { memoryCost: number; timeCost: number; parallelism: number },
) {
  return argon2id({
    password,
    salt: crypto.getRandomValues(new Uint8Array(16)),
    memorySize: options.memoryCost,
    iterations: options.timeCost,
    parallelism: options.parallelism,
    hashLength: 32,
    outputType: "encoded",
  });
}

export function verify(hash: string, password: string) {
  return argon2Verify({ hash, password });
}
