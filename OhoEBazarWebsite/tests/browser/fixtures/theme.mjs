// Every API request is fulfilled in the browser. These tests cannot write to a live service.
const token = "fixture." + Buffer.from(JSON.stringify({ sub: "theme-shopper" })).toString("base64url") + ".fixture";
const category = { _id: "qa-audio", name: "Audio" };
const vendor = { _id: "qa-shop", name: "Fixture shop", city: "Indore", subDistrict: "Indore" };
const product = { _id: "qa-headphones", name: "QA headphones", category, vendor, price: 999, mrp: 1299, stock: 4, inStock: true, moq: 1, thumbnail: "/images/headphones.webp", gallery: ["/images/headphones.webp"] };
const summary = quantity => ({ subTotal: quantity * 999, taxTotal: 0, shippingCharge: 0, grandTotal: quantity * 999 });

export async function themeFixture(page, { signedIn = false, items = [], multi = false } = {}) {
  const calls = [];
  let cart = items;
  const detail = multi ? { ...product, variantType: "multi", combinations: [{ sku: "QA-S", size: "Small", price: 999, stock: 1 }, { sku: "QA-L", size: "Large", price: 1099, stock: 3 }] } : product;
  await page.addInitScript(({ signedIn, token }) => { if (signedIn) sessionStorage.setItem("oho.shop.session", token); }, { signedIn, token });
  await page.route("https://**", route => route.abort());
  await page.route("**/api/**", async route => {
    const url = new URL(route.request().url()), path = url.pathname.replace(/^\/api/, "");
    const body = route.request().postDataJSON();
    calls.push({ path, query: Object.fromEntries(url.searchParams), method: route.request().method(), body });
    let data = [], extra = {};
    if (path === "/public/products") data = /unknown/.test(url.searchParams.get("search") || "") ? [] : [product];
    else if (path.startsWith("/public/product-detail/")) data = [detail];
    else if (path === "/public/categories") data = [category];
    else if (path === "/public/sub-categories") data = [{ _id: "qa-wireless", name: "Wireless" }];
    else if (path === "/public/app-config") data = [{ features: { videoEnabledUser: true }, payment_methods: [{ type: "online", isActive: true }, { type: "cod", isActive: true }] }];
    else if (path === "/public/vendors") data = [vendor];
    else if (path === "/public/video-feeds") data = [1, 2].map(n => ({ _id: "reel-" + n, type: "ecom", title: "Shop film " + n, video: "/media/unavailable-fixture.mp4", vendor, product }));
    else if (path === "/public/referrals/config") data = [{ enabled: true, referrerReward: 25, inviteeReward: 10 }];
    else if (path === "/public/cities") data = [{ _id: "city-qa", name: "Indore" }];
    else if (path === "/public/cities/city-qa/sub-districts") data = [{ _id: "area-qa", name: "Indore" }];
    else if (path === "/user/auth/otp/verify") data = body.purpose === "register" ? [{ registrationToken: "verified-fixture" }] : [{ token }];
    else if (path === "/user/auth/register/complete" || path === "/user/auth/login") data = [{ token }];
    else if (path === "/user/auth/me") data = [{ user: { name: "Fixture shopper", phone: "9999999999", email: "fixture@example.invalid" } }];
    else if (path === "/user/cart") { data = cart; extra.summary = summary(cart.reduce((n, item) => n + item.quantity, 0)); }
    else if (path.startsWith("/user/cart-add/")) {
      cart = body.quantity ? [{ productId: product._id, productName: product.name, quantity: body.quantity, variantSku: body.variantSku || "", unitPrice: 999, thumbnail: product.thumbnail, vendor }] : [];
      data = cart;
    }
    else if (path === "/user/shipping-addresses") data = [{ _id: "address-qa", fullName: "Fixture shopper", houseNoBuilding: "1", roadAreaColony: "Fixture road", city: "Indore", subDistrict: "Indore", pincode: "452001", ecomAvailable: true }];
    else if (path === "/user/wallet") data = [{ walletBalance: 500 }];
    else if (path === "/user/order-history") data = [{ orderId: "order-qa", orderNumber: "QA-1", productName: product.name, statusLabel: "Processing", totalAmount: 999, thumbnail: product.thumbnail }];
    else if (path === "/user/checkout/validate") data = [{ orderAllowed: true }];
    else if (path === "/user/checkout") data = [{ orderId: "order-qa", orderNumber: "QA-1", requiresPayment: true, razorpay: { keyId: "fixture-key", orderId: "fixture-order", amountPaise: 99900, currency: "INR" } }];
    await route.fulfill({ json: { data, pagination: { pages: 1, total: data.length }, ...extra } });
  });
  return calls;
}
