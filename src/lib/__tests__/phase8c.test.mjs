import test from "node:test";
import assert from "node:assert/strict";

/**
 * Phase 8C — ImageKit upload security, file validation, URL building and
 * delete permissions.
 *
 * The endpoint must be known before `@/lib/images` is evaluated (it reads the
 * env at module load), so it is set first and the modules are imported
 * dynamically. Node runs each test file in its own process, so this cannot
 * leak into other suites.
 */
process.env.NEXT_PUBLIC_IMAGEKIT_URL_ENDPOINT =
  "https://ik.imagekit.io/craftly";

const images = await import("../images.ts");
const nextImageLoader = (await import("../imagekit/nextImageLoader.ts"))
  .default;
const {
  handleImageKitAuth,
  RateLimitedError,
  UPLOAD_AUTH_TTL_SECONDS,
} = await import("../imagekit/auth.ts");
const {
  resolveUploadFolder,
  canDeleteImageFile,
  productFolder,
  CATEGORY_FOLDER,
  BANNER_FOLDER,
} = await import("../imagekit/folders.ts");

const SELLER_A = "11111111-1111-4111-8111-111111111111";
const SELLER_B = "22222222-2222-4222-8222-222222222222";

/* ------------------------------------------------------- file validation */

test("validateImageFile rejects wrong types, oversized and empty files", () => {
  const gif = images.validateImageFile({
    name: "anim.gif",
    type: "image/gif",
    size: 1000,
  });
  assert.equal(gif.ok, false);
  assert.match(gif.message, /JPG, PNG or WebP/);

  const svg = images.validateImageFile({
    name: "logo.svg",
    type: "image/svg+xml",
    size: 1000,
  });
  assert.equal(svg.ok, false);

  const oversize = images.validateImageFile({
    name: "huge.jpg",
    type: "image/jpeg",
    size: images.MAX_IMAGE_FILE_BYTES + 1,
  });
  assert.equal(oversize.ok, false);
  assert.match(oversize.message, /5 MB/);

  const empty = images.validateImageFile({
    name: "empty.png",
    type: "image/png",
    size: 0,
  });
  assert.equal(empty.ok, false);

  // The hard cap the uploader and server action agree on.
  assert.equal(images.MAX_PRODUCT_IMAGES, 8);
  assert.equal(images.MAX_IMAGE_FILE_BYTES, 5 * 1024 * 1024);
});

test("validateImageFile accepts JPG, PNG and WebP (type or extension)", () => {
  for (const type of ["image/jpeg", "image/png", "image/webp"]) {
    const result = images.validateImageFile({
      name: `photo.${type.split("/")[1]}`,
      type,
      size: 2048,
    });
    assert.equal(result.ok, true, `${type} should be accepted`);
  }
  // Some browsers report no MIME type; fall back to the extension.
  const noType = images.validateImageFile({
    name: "photo.webp",
    type: "",
    size: 2048,
  });
  assert.equal(noType.ok, true);
});

test("remainingImageSlots enforces the 8-image cap", () => {
  assert.equal(images.remainingImageSlots(0), 8);
  assert.equal(images.remainingImageSlots(3), 5);
  assert.equal(images.remainingImageSlots(8), 0);
  // In-flight uploads counted past the cap never go negative.
  assert.equal(images.remainingImageSlots(9), 0);
  assert.equal(images.remainingImageSlots(2, 3), 1);
});

/* ------------------------------------------------------------ URL builder */

test("buildImageUrl appends transforms only to ImageKit URLs", () => {
  const ik = "https://ik.imagekit.io/craftly/products/aa/b.jpg";
  assert.equal(
    images.buildImageUrl(ik, { width: 320 }),
    `${ik}?tr=w-320,q-80,f-auto`
  );
  assert.equal(
    images.buildImageUrl(ik, { width: 320, quality: 90 }),
    `${ik}?tr=w-320,q-90,f-auto`
  );
  // No width still forces auto-format + default quality.
  assert.equal(images.buildImageUrl(ik), `${ik}?tr=q-80,f-auto`);
  // Existing query strings are joined with &, never clobbered.
  assert.equal(
    images.buildImageUrl(`${ik}?v=1`, { width: 100 }),
    `${ik}?v=1&tr=w-100,q-80,f-auto`
  );

  // Local placeholders, data URLs and motif keys pass through untouched.
  assert.equal(
    images.buildImageUrl("/images/products/x.jpg", { width: 320 }),
    "/images/products/x.jpg"
  );
  assert.equal(images.buildImageUrl("data:image/png;base64,AAA"), "data:image/png;base64,AAA");
  assert.equal(images.buildImageUrl(""), "");
  assert.equal(images.buildImageUrl(null), "");
});

test("next/image loader builds width-specific delivery URLs", () => {
  const ik = "https://ik.imagekit.io/craftly/banners/h.jpg";
  assert.equal(
    nextImageLoader({ src: ik, width: 640 }),
    `${ik}?tr=w-640,q-80,f-auto`
  );
  // Local images bypass the transform pipeline entirely.
  assert.equal(
    nextImageLoader({ src: "/images/products/y.jpg", width: 640 }),
    "/images/products/y.jpg"
  );
});

/* -------------------------------------------------- migration 005 hydration */

test("normalizeImageAssets hydrates legacy string rows into image assets", () => {
  const assets = images.normalizeImageAssets([
    "/images/products/old.jpg",
    { url: "https://ik.imagekit.io/craftly/p/new.jpg", fileId: "file-1", alt: "Peony" },
    null,
    { nope: true },
    "",
    "  ",
  ]);
  assert.deepEqual(assets, [
    { url: "/images/products/old.jpg", fileId: null, alt: null },
    {
      url: "https://ik.imagekit.io/craftly/p/new.jpg",
      fileId: "file-1",
      alt: "Peony",
    },
  ]);
  assert.deepEqual(images.normalizeImageAssets("not-an-array"), []);
});

/* ------------------------------------------------- upload auth (route core) */

function makeDeps(overrides = {}) {
  const signedTtls = [];
  return {
    signedTtls,
    deps: {
      authenticate: async () =>
        "caller" in overrides ? overrides.caller : null,
      enforceRateLimit:
        overrides.enforceRateLimit ?? (async () => undefined),
      signAuthParams: (ttl) => {
        signedTtls.push(ttl);
        return { token: "tok-123", expire: 1765000000, signature: "sig-456" };
      },
    },
  };
}

test("upload auth: anonymous callers get 401 and no credentials", async () => {
  const { deps, signedTtls } = makeDeps({ caller: null });
  const result = await handleImageKitAuth(null, deps);
  assert.equal(result.status, 401);
  assert.equal(result.body.error, "auth_required");
  assert.equal(signedTtls.length, 0);
});

test("upload auth: customers get 403 and no credentials", async () => {
  const { deps, signedTtls } = makeDeps({
    caller: { role: "customer", sellerId: null },
  });
  const result = await handleImageKitAuth(null, deps);
  assert.equal(result.status, 403);
  assert.equal(result.body.error, "forbidden");
  assert.equal(signedTtls.length, 0);
});

test("upload auth: admins receive short-lived signed credentials", async () => {
  const { deps, signedTtls } = makeDeps({
    caller: { role: "admin", sellerId: null },
  });
  const result = await handleImageKitAuth(CATEGORY_FOLDER, deps);
  assert.equal(result.status, 200);
  assert.equal(result.body.folder, CATEGORY_FOLDER);
  assert.equal(result.body.token, "tok-123");
  assert.equal(result.body.signature, "sig-456");
  assert.equal(result.body.expire, 1765000000);
  assert.deepEqual(signedTtls, [UPLOAD_AUTH_TTL_SECONDS]);
  assert.equal(UPLOAD_AUTH_TTL_SECONDS, 600);
});

test("upload auth: sellers are clamped to their own product folder", async () => {
  const { deps } = makeDeps({
    caller: { role: "seller", sellerId: SELLER_A },
  });
  // Asking for another seller's folder must not widen access.
  const result = await handleImageKitAuth(
    `/craftly/products/${SELLER_B}`,
    deps
  );
  assert.equal(result.status, 200);
  assert.equal(result.body.folder, productFolder(SELLER_A));

  // A missing folder hint still lands in the caller's own folder.
  const noFolder = await handleImageKitAuth(null, deps);
  assert.equal(noFolder.status, 200);
  assert.equal(noFolder.body.folder, productFolder(SELLER_A));
});

test("upload auth: sellers cannot target category or banner folders", async () => {
  const { deps, signedTtls } = makeDeps({
    caller: { role: "seller", sellerId: SELLER_A },
  });
  for (const folder of [CATEGORY_FOLDER, BANNER_FOLDER]) {
    const result = await handleImageKitAuth(folder, deps);
    assert.equal(result.status, 403, `${folder} must be admin-only`);
  }
  assert.equal(signedTtls.length, 0);
});

test("upload auth: rate-limited callers get 429 and no credentials", async () => {
  const { deps, signedTtls } = makeDeps({
    caller: { role: "admin", sellerId: null },
    enforceRateLimit: async () => {
      throw new RateLimitedError();
    },
  });
  const result = await handleImageKitAuth(CATEGORY_FOLDER, deps);
  assert.equal(result.status, 429);
  assert.equal(result.body.error, "rate_limited");
  assert.match(result.body.message, /wait a few minutes/);
  assert.equal(signedTtls.length, 0);
});

test("upload auth: unexpected limiter failures propagate to the route", async () => {
  const { deps } = makeDeps({
    caller: { role: "admin", sellerId: null },
    enforceRateLimit: async () => {
      throw new Error("database unavailable");
    },
  });
  await assert.rejects(
    () => handleImageKitAuth(CATEGORY_FOLDER, deps),
    /database unavailable/
  );
});

/* ------------------------------------------------------- folder resolution */

test("resolveUploadFolder computes admin defaults and rejects unknown paths", () => {
  assert.deepEqual(resolveUploadFolder({ role: "admin", requested: null }), {
    ok: true,
    folder: "/craftly/products",
  });
  assert.deepEqual(
    resolveUploadFolder({ role: "admin", requested: BANNER_FOLDER }),
    { ok: true, folder: BANNER_FOLDER }
  );
  assert.deepEqual(
    resolveUploadFolder({
      role: "admin",
      requested: `/craftly/products/${SELLER_A}`,
    }),
    { ok: true, folder: `/craftly/products/${SELLER_A}` }
  );
  // Paths outside the managed tree are rejected even for admins.
  assert.deepEqual(
    resolveUploadFolder({ role: "admin", requested: "/craftly/../secrets" }),
    { ok: false, status: 403 }
  );
  assert.deepEqual(resolveUploadFolder({ role: "customer" }), {
    ok: false,
    status: 403,
  });
  // A seller without a usable id cannot upload at all.
  assert.deepEqual(resolveUploadFolder({ role: "seller", sellerId: null }), {
    ok: false,
    status: 403,
  });
});

/* ------------------------------------------------------- delete permission */

test("canDeleteImageFile: sellers cannot delete another seller's image", () => {
  const ownFile = `${productFolder(SELLER_A)}/photo-1.jpg`;
  const otherFile = `${productFolder(SELLER_B)}/photo-2.jpg`;

  assert.equal(canDeleteImageFile("seller", SELLER_A, ownFile), true);
  assert.equal(canDeleteImageFile("seller", SELLER_A, otherFile), false);
  assert.equal(
    canDeleteImageFile("seller", SELLER_A, `${CATEGORY_FOLDER}/cat.jpg`),
    false
  );

  // Admins own everything under /craftly/; nobody owns anything outside it.
  assert.equal(canDeleteImageFile("admin", null, otherFile), true);
  assert.equal(canDeleteImageFile("admin", null, CATEGORY_FOLDER + "/c.png"), true);
  assert.equal(canDeleteImageFile("customer", null, ownFile), false);
  assert.equal(canDeleteImageFile("admin", null, "/uploads/x.jpg"), false);
  assert.equal(canDeleteImageFile("admin", null, null), false);

  // Prefix trickery: a seller id must match a full folder segment.
  assert.equal(
    canDeleteImageFile(
      "seller",
      SELLER_A,
      `/craftly/products/${SELLER_A}-evil/x.jpg`
    ),
    false
  );
});

/* ----------------------------------------------------------- file naming */

test("buildUploadFileName strips path segments and stays unique", () => {
  const name = images.buildUploadFileName("../../etc/passwd photo.PNG", "image/png");
  assert.equal(name.includes("/"), false);
  assert.equal(name.includes(".."), false);
  assert.equal(name.includes("\\"), false);
  assert.match(name, /^passwd-photo-[a-z0-9]+\.png$/);

  const webp = images.buildUploadFileName("shot.WEBP", "image/webp");
  assert.match(webp, /\.webp$/);

  // Unknown MIME + bad extension safely falls back to jpg.
  const fallback = images.buildUploadFileName("weird.gif", "image/gif");
  assert.match(fallback, /\.jpg$/);

  // Unique suffix: two uploads of the same name never collide.
  const first = images.buildUploadFileName("same.jpg", "image/jpeg");
  const second = images.buildUploadFileName("same.jpg", "image/jpeg");
  assert.notEqual(first, second);
});
