import { generateKeyPairSync, sign } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { expect, it } from "vitest";

it("requires the pinned Ed25519 signature over exactly the tagged release packages", () => {
  const dir = mkdtempSync(join(tmpdir(), "hostspan-release-check-"));
  const script = resolve(import.meta.dirname, "../../scripts/sign-release.mjs");
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const raw = publicKey.export({ type: "spki", format: "der" }).subarray(-32).toString("base64");
  const names = ["linux-amd64.deb", "linux-x86_64.AppImage", "mac-arm64.dmg", "mac-arm64.zip",
    "mac-x64.dmg", "mac-x64.zip", "win-x64.exe", "win-x64.zip"].map(name => `HostSpan-1.2.3-${name}`);
  names.push("hostspan-1.2.3.tgz");
  const manifest = names.map(name => `${"a".repeat(64)}  ${name}\n`).join("");
  const signature = (text: string) => sign(null, Buffer.from(text), privateKey).toString("base64");
  function verify(text: string, sig: string, key = raw) {
    writeFileSync(join(dir, "SHA256SUMS.txt"), text);
    const result = spawnSync(process.execPath, [script, "verify", "v1.2.3"], {
      cwd: dir, env: { ...process.env, HOSTSPAN_RELEASE_PUBLIC_KEY: key, RELEASE_SIGNATURE: sig },
      encoding: "utf8", timeout: 5000,
    });
    if (result.error) throw result.error;
    return result.status;
  }
  try {
    const valid = signature(manifest);
    expect(verify(manifest, "")).toBe(1);
    expect(verify(manifest, valid, "")).toBe(1);
    expect(verify(manifest.replace(/^a/, "b"), valid)).toBe(1);
    for (const modified of [
      manifest.slice(manifest.indexOf("\n") + 1),
      manifest + manifest,
      manifest.replaceAll("1.2.3", "1.2.4"),
      manifest.replace("linux-amd64.deb", "other.deb"),
    ]) expect(verify(modified, signature(modified))).toBe(1);
    expect(verify(manifest, valid)).toBe(0);
    expect(readFileSync(join(dir, "SHA256SUMS.txt.sig")).toString("base64")).toBe(valid);
    expect(readFileSync(join(dir, "hostspan-release.pem"), "utf8"))
      .toBe(publicKey.export({ type: "spki", format: "pem" }));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
