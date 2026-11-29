/**
 * @author Trương Công Quảng Đại
 * @file tests/web-server.test.js
 * @description Kiem thu may chu web tinh offline (serve-web.js): cap phat ethers local, demo-accounts va chan path traversal.
 */

const http = require("http");
const path = require("path");
const { expect } = require("chai");

const ROOT_DIR = path.resolve(__dirname, "..");

function httpGetRaw(port, rawPath) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        host: "127.0.0.1",
        port,
        path: rawPath,
        method: "GET",
      },
      (res) => {
        const chunks = [];
        res.on("data", (chunk) => chunks.push(chunk));
        res.on("end", () => {
          resolve({
            statusCode: res.statusCode,
            headers: res.headers,
            body: Buffer.concat(chunks).toString("utf8"),
          });
        });
      }
    );
    req.on("error", reject);
    req.end();
  });
}

describe("Offline Static Web Server (serve-web.js)", function () {
  let server;
  let port;

  before(async function () {
    const { createStaticServer } = require("../src/scripts/serve-web.js");
    server = createStaticServer({ rootDir: ROOT_DIR });
    await new Promise((resolve) => {
      server.listen(0, "127.0.0.1", () => {
        port = server.address().port;
        resolve();
      });
    });
  });

  after(async function () {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it("should serve local ethers.js ESM bundle at /vendor/ethers.min.js", async function () {
    const res = await httpGetRaw(port, "/vendor/ethers.min.js");
    expect(res.statusCode).to.equal(200);
    expect(res.headers["content-type"]).to.include("javascript");
    expect(res.body.length).to.be.greaterThan(10000);
  });

  it("should serve demo-accounts.json at /data/demo_keys/demo-accounts.json", async function () {
    const res = await httpGetRaw(port, "/data/demo_keys/demo-accounts.json");
    expect(res.statusCode).to.equal(200);
    expect(res.headers["content-type"]).to.include("application/json");
    const parsed = JSON.parse(res.body);
    expect(parsed.accounts).to.be.an("array").with.lengthOf(3);
  });

  it("should reject path traversal attempts with HTTP 403", async function () {
    const attacks = [
      "/../../config/.env.example",
      "/%2e%2e/%2e%2e/package.json",
      "/..%5c..%5cpackage.json",
      "/config/hardhat.config.js",
    ];
    for (const attackPath of attacks) {
      const res = await httpGetRaw(port, attackPath);
      expect([403, 404]).to.include(res.statusCode);
      if (attackPath.includes("..") || attackPath.includes("%2e")) {
        expect(res.statusCode, `Expected 403 for ${attackPath}`).to.equal(403);
      }
      expect(res.body).to.not.include("SEPOLIA_RPC_URL");
      expect(res.body).to.not.include("dt28-diploma-verification");
    }
  });
});
