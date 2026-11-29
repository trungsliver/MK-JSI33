import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js";
import {
  getAuth,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js";
import {
  getFirestore,
  collection,
  doc,
  getDocs,
  runTransaction,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js";
import { firebaseConfig } from "./firebase-config.js";

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const CART_KEY = "cart";
const CHECKOUT_INTENT_KEY = "my-empire-checkout-intent";
const FALLBACK_IMAGE = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><rect width="80" height="80" rx="18" fill="#fff3e5"/><path d="m20 36 20-13 20 13v22H20z" fill="none" stroke="#f06b45" stroke-width="4" stroke-linejoin="round"/><circle cx="40" cy="43" r="6" fill="#ffbf47"/></svg>'
)}`;
const PHONE_PATTERN = /^(?:0|\+?84)(?:3[2-9]|5[25689]|7[06-9]|8[1-9]|9[0-9])\d{7}$/;

const cartItemsElement = document.getElementById("cart-items");
const cartCountElement = document.getElementById("cart-item-count");
const subtotalElement = document.getElementById("subtotal-value");
const totalElement = document.getElementById("total-value");
const checkoutForm = document.getElementById("checkout-form");
const checkoutButton = document.getElementById("place-order-button");
const checkoutMessage = document.getElementById("checkout-message");
const feedback = document.getElementById("cart-feedback");
const paymentRadios = [...document.querySelectorAll('input[name="payment-method"]')];
const cardDetails = document.getElementById("card-details");
const removeModal = bootstrap.Modal.getOrCreateInstance(document.getElementById("remove-item-modal"));

let cart = [];
let currentUser = null;
let authResolved = false;
let removalTarget = null;
let checkoutInProgress = false;

function escapeHTML(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function numberValue(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function safeImageURL(value) {
  if (typeof value !== "string" || !value.trim()) return FALLBACK_IMAGE;
  try {
    const url = new URL(value, window.location.href);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : FALLBACK_IMAGE;
  } catch {
    return FALLBACK_IMAGE;
  }
}

function formatCurrency(value) {
  return new Intl.NumberFormat("vi-VN", {
    style: "currency",
    currency: "VND",
    maximumFractionDigits: 0
  }).format(value);
}

function setCheckoutMessage(message = "", type = "") {
  checkoutMessage.textContent = message;
  checkoutMessage.classList.toggle("is-error", type === "error");
  checkoutMessage.classList.toggle("is-success", type === "success");
}

function showFeedback(message, type = "success", orderId = "") {
  feedback.hidden = false;
  feedback.classList.toggle("is-error", type === "error");
  feedback.classList.toggle("is-success", type === "success");
  feedback.innerHTML = type === "success"
    ? `<strong>Đặt hàng thành công!</strong>${escapeHTML(message)}${orderId ? `<br>Mã đơn hàng: <b>${escapeHTML(orderId)}</b>` : ""}`
    : escapeHTML(message);
  feedback.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function setButtonBusy(busy) {
  if (busy) {
    checkoutButton.dataset.originalHtml = checkoutButton.innerHTML;
    checkoutButton.disabled = true;
    checkoutButton.innerHTML = '<span class="spinner-border spinner-border-sm" aria-hidden="true"></span><span>Đang xử lý đơn hàng...</span>';
    return;
  }
  checkoutButton.disabled = !canCheckout();
  if (checkoutButton.dataset.originalHtml) {
    checkoutButton.innerHTML = checkoutButton.dataset.originalHtml;
    delete checkoutButton.dataset.originalHtml;
  }
}

function readStoredUser() {
  for (const key of ["currentUser", "current_user", "current_users"]) {
    const rawUser = localStorage.getItem(key);
    if (!rawUser) continue;
    try {
      const user = JSON.parse(rawUser);
      if (user && typeof user === "object") return user;
    } catch (error) {
      console.warn(`Thông tin tài khoản trong "${key}" không đọc được.`, error);
    }
  }
  return null;
}

function renderCustomer() {
  const storedUser = readStoredUser();
  const isSignedIn = Boolean(currentUser);
  const profileMatches = isSignedIn && (
    storedUser?.uid === currentUser.uid ||
    (!storedUser?.uid && storedUser?.email === currentUser.email)
  );
  const username = (profileMatches ? storedUser.username || storedUser.displayName : "") ||
    currentUser?.displayName || storedUser?.username || storedUser?.displayName;
  const email = currentUser?.email || storedUser?.email || "";
  const phone = storedUser?.phone || storedUser?.sdt || "";

  document.getElementById("customer-name").textContent = username || "Thành viên My Empire";
  document.getElementById("customer-email").textContent = email || "Email chưa cập nhật";
  document.getElementById("customer-avatar").textContent = (username || email || "M").trim().charAt(0).toLocaleUpperCase("vi");
  document.getElementById("auth-hint").hidden = !authResolved || isSignedIn;
  document.getElementById("checkout-phone").value ||= phone;
  checkoutButton.disabled = !canCheckout();
}

function canCheckout() {
  return authResolved && Boolean(currentUser) && cart.length > 0 && !checkoutInProgress;
}

function readCart() {
  const storedCart = localStorage.getItem(CART_KEY);
  if (!storedCart) return [];
  const parsedCart = JSON.parse(storedCart);
  if (!Array.isArray(parsedCart)) {
    throw new TypeError("Dữ liệu giỏ hàng trong localStorage không đúng định dạng mảng.");
  }
  return parsedCart.map((item, index) => {
    if (!item || typeof item !== "object") {
      throw new TypeError(`Sản phẩm thứ ${index + 1} trong giỏ hàng không hợp lệ.`);
    }
    return {
      ...item,
      productId: String(item.productId ?? item.docId ?? item.id ?? ""),
      name: String(item.name || "Sản phẩm My Empire"),
      price: Math.max(0, numberValue(item.price)),
      quantity: Math.max(1, Math.floor(numberValue(item.quantity, 1))),
      stock: Math.max(0, numberValue(item.stock))
    };
  });
}

function saveCart() {
  localStorage.setItem(CART_KEY, JSON.stringify(cart));
  window.dispatchEvent(new CustomEvent("my-empire:cart-updated", { detail: { cart } }));
}

function cartItemHTML(item, index) {
  const stock = Math.max(0, numberValue(item.stock));
  const quantity = Math.max(1, numberValue(item.quantity, 1));
  const lineTotal = Math.max(0, numberValue(item.price)) * quantity;
  const specs = [item.brand, item.ageRange ? `${item.ageRange} tuổi` : "", item.material]
    .filter(Boolean)
    .slice(0, 2)
    .map(spec => `<span>${escapeHTML(spec)}</span>`)
    .join("");

  return `
    <article class="cart-item" data-cart-index="${index}">
      <div class="cart-item-image">
        <img src="${escapeHTML(safeImageURL(item.image))}" alt="${escapeHTML(item.name)}" loading="lazy">
      </div>
      <div class="cart-item-main">
        <span class="cart-item-category">${escapeHTML(item.category || "Đồ chơi")}</span>
        <h3 title="${escapeHTML(item.name)}">${escapeHTML(item.name)}</h3>
        ${specs ? `<div class="cart-item-meta">${specs}</div>` : ""}
        ${stock <= 0 ? '<span class="cart-stock-warning"><i class="bi bi-exclamation-circle" aria-hidden="true"></i> Hiện đã hết hàng</span>' : ""}
        <div class="cart-item-price">${formatCurrency(lineTotal)}</div>
      </div>
      <div class="cart-item-side">
        <div class="quantity-control" aria-label="Điều chỉnh số lượng ${escapeHTML(item.name)}">
          <button class="quantity-button" type="button" data-quantity="-1" data-index="${index}"
            aria-label="Giảm số lượng" ${quantity <= 1 ? "disabled" : ""}>
            <i class="bi bi-dash" aria-hidden="true"></i>
          </button>
          <span class="quantity-value">${quantity}</span>
          <button class="quantity-button" type="button" data-quantity="1" data-index="${index}"
            aria-label="Tăng số lượng" ${quantity >= stock ? "disabled" : ""}>
            <i class="bi bi-plus" aria-hidden="true"></i>
          </button>
        </div>
        <button class="remove-item-button" type="button" data-remove-index="${index}">
          <i class="bi bi-trash3" aria-hidden="true"></i><span>Xóa</span>
        </button>
      </div>
    </article>`;
}

function renderCart() {
  const totalQuantity = cart.reduce((total, item) => total + item.quantity, 0);
  const subtotal = cart.reduce((total, item) =>
    total + Math.max(0, numberValue(item.price)) * Math.max(0, numberValue(item.quantity)), 0);
  cartCountElement.textContent = String(totalQuantity);
  subtotalElement.textContent = formatCurrency(subtotal);
  totalElement.textContent = formatCurrency(subtotal);
  document.getElementById("clear-cart-button").hidden = cart.length === 0;
  checkoutButton.disabled = !canCheckout();

  if (!cart.length) {
    cartItemsElement.innerHTML = `
      <div class="cart-empty">
        <i class="bi bi-bag-heart" aria-hidden="true"></i>
        <h3>Giỏ hàng đang chờ niềm vui</h3>
        <p>Chọn một món đồ chơi thật thú vị để thêm vào giỏ hàng của bạn nhé.</p>
        <a href="products.html">Khám phá sản phẩm <i class="bi bi-arrow-right" aria-hidden="true"></i></a>
      </div>`;
    return;
  }

  cartItemsElement.innerHTML = cart.map(cartItemHTML).join("");
}

function updateCartFromStorage() {
  try {
    cart = readCart();
    renderCart();
  } catch (error) {
    console.error("Không thể đọc giỏ hàng:", error);
    cart = [];
    renderCart();
    showFeedback("Không thể đọc giỏ hàng đã lưu. Vui lòng xóa dữ liệu “cart” trong localStorage rồi thử lại.", "error");
  }
}

function openRemoveDialog(index = null) {
  removalTarget = index;
  const description = document.getElementById("remove-item-description");
  const title = document.getElementById("remove-item-title");
  const confirmButton = document.getElementById("confirm-remove-button");
  if (index === null) {
    title.textContent = "Xóa toàn bộ giỏ hàng?";
    description.textContent = "Tất cả sản phẩm sẽ được xóa khỏi giỏ hàng của bạn.";
    confirmButton.textContent = "Xóa tất cả";
  } else {
    title.textContent = "Xóa sản phẩm?";
    description.textContent = `“${cart[index]?.name || "Sản phẩm"}” sẽ được xóa khỏi giỏ hàng.`;
    confirmButton.textContent = "Xóa sản phẩm";
  }
  removeModal.show();
}

function validateVietnamPhone(phone) {
  return PHONE_PATTERN.test(phone.replace(/[\s().-]/g, ""));
}

function validateCardNumber(cardNumber) {
  const digits = cardNumber.replace(/\D/g, "");
  if (digits.length < 13 || digits.length > 19) return false;
  let sum = 0;
  let shouldDouble = false;
  for (let index = digits.length - 1; index >= 0; index -= 1) {
    let digit = Number(digits[index]);
    if (shouldDouble) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    shouldDouble = !shouldDouble;
  }
  return sum % 10 === 0;
}

function validateCardExpiry(value) {
  const match = value.match(/^(0[1-9]|1[0-2])\/(\d{2})$/);
  if (!match) return false;
  const month = Number(match[1]);
  const year = 2000 + Number(match[2]);
  const now = new Date();
  return year > now.getFullYear() || (year === now.getFullYear() && month >= now.getMonth() + 1);
}

function validateCheckout(paymentMethod) {
  if (!authResolved || !currentUser) {
    return "Vui lòng đăng nhập vào tài khoản My Empire trước khi đặt hàng.";
  }
  if (!currentUser.email) return "Tài khoản cần có email để lưu đơn hàng. Hãy cập nhật email rồi thử lại.";
  if (!cart.length) return "Giỏ hàng đang trống.";
  const phone = document.getElementById("checkout-phone").value.trim();
  if (!validateVietnamPhone(phone)) {
    document.getElementById("checkout-phone").focus();
    return "Vui lòng nhập số điện thoại Việt Nam hợp lệ.";
  }
  const address = document.getElementById("checkout-address").value.trim();
  if (address.length < 8) {
    document.getElementById("checkout-address").focus();
    return "Vui lòng nhập địa chỉ giao hàng đầy đủ.";
  }
  if (paymentMethod === "card") {
    const cardholder = document.getElementById("cardholder-name").value.trim();
    const cardNumber = document.getElementById("card-number").value.trim();
    const expiry = document.getElementById("card-expiry").value.trim();
    const cvv = document.getElementById("card-cvv").value.trim();
    if (cardholder.length < 3) {
      document.getElementById("cardholder-name").focus();
      return "Vui lòng nhập tên chủ thẻ thử nghiệm.";
    }
    if (!validateCardNumber(cardNumber)) {
      document.getElementById("card-number").focus();
      return "Số thẻ thử nghiệm chưa đúng định dạng.";
    }
    if (!validateCardExpiry(expiry)) {
      document.getElementById("card-expiry").focus();
      return "Ngày hết hạn cần đúng định dạng MM/YY và chưa hết hạn.";
    }
    if (!/^\d{3,4}$/.test(cvv)) {
      document.getElementById("card-cvv").focus();
      return "Mã CVV thử nghiệm cần có 3 hoặc 4 chữ số.";
    }
  }
  return "";
}

function getCheckoutIntent(fingerprint) {
  let existingIntent = null;
  try {
    existingIntent = JSON.parse(localStorage.getItem(CHECKOUT_INTENT_KEY) || "null");
  } catch (error) {
    console.warn("Không thể đọc mã yêu cầu thanh toán trước đó.", error);
  }
  if (existingIntent?.fingerprint === fingerprint && existingIntent?.id) return existingIntent;
  const id = `me_${Date.now().toString(36)}_${crypto.randomUUID().replace(/-/g, "")}`;
  const intent = { fingerprint, id };
  localStorage.setItem(CHECKOUT_INTENT_KEY, JSON.stringify(intent));
  return intent;
}

function buildOrderFingerprint(orderInput) {
  const normalized = JSON.stringify({
    uid: orderInput.uid,
    paymentMethod: orderInput.paymentMethod,
    phone: orderInput.phone,
    address: orderInput.address,
    note: orderInput.note,
    items: orderInput.items.map(item => [item.productId, item.quantity])
  });
  let hash = 2166136261;
  for (let index = 0; index < normalized.length; index += 1) {
    hash ^= normalized.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16);
}

function mapProducts(snapshot) {
  const byDocumentId = new Map();
  const byProductId = new Map();
  snapshot.docs.forEach(productDocument => {
    const product = { ...productDocument.data(), docId: productDocument.id };
    byDocumentId.set(productDocument.id, product);
    if (product.id !== undefined && product.id !== null) {
      byProductId.set(String(product.id), product);
    }
  });
  return { byDocumentId, byProductId };
}

function stockConflictError(conflicts) {
  const error = new Error(
    conflicts.map(item => item.missing
      ? `“${item.name}” không còn trong cửa hàng.`
      : `“${item.name}”: bạn đặt ${item.requested}, nhưng hiện chỉ còn ${item.available}.`
    ).join(" ")
  );
  error.code = "cart/insufficient-stock";
  error.conflicts = conflicts;
  return error;
}

async function submitOrder(orderInput) {
  const productsSnapshot = await getDocs(collection(db, "products"));
  const { byDocumentId, byProductId } = mapProducts(productsSnapshot);
  const resolvedItems = orderInput.items.map(item => {
    const product = byDocumentId.get(item.productId) || byProductId.get(item.productId);
    if (!product) {
      throw stockConflictError([{
        productId: item.productId,
        name: item.name,
        requested: item.quantity,
        available: 0,
        missing: true
      }]);
    }
    return {
      productId: product.docId,
      productRef: doc(db, "products", product.docId),
      quantity: item.quantity,
      cartName: item.name
    };
  });

  const aggregatedItems = [...resolvedItems.reduce((itemsById, item) => {
    const existing = itemsById.get(item.productId);
    if (existing) {
      existing.quantity += item.quantity;
    } else {
      itemsById.set(item.productId, { ...item });
    }
    return itemsById;
  }, new Map()).values()];
  const createdAtISO = new Date().toISOString();
  const fingerprint = buildOrderFingerprint(orderInput);
  const intent = getCheckoutIntent(fingerprint);
  const orderRef = doc(db, "orders", intent.id);

  const result = await runTransaction(db, async transaction => {
    const existingOrder = await transaction.get(orderRef);
    if (existingOrder.exists()) {
      return {
        alreadyExists: true,
        orderId: existingOrder.id,
        total: numberValue(existingOrder.data().total)
      };
    }

    const productSnapshots = await Promise.all(
      aggregatedItems.map(item => transaction.get(item.productRef))
    );
    const conflicts = [];
    const verifiedItems = aggregatedItems.map((item, index) => {
      const productSnapshot = productSnapshots[index];
      if (!productSnapshot.exists()) {
        conflicts.push({
          productId: item.productId,
          name: item.cartName,
          requested: item.quantity,
          available: 0,
          missing: true
        });
        return null;
      }

      const product = { ...productSnapshot.data(), docId: productSnapshot.id };
      const stock = Math.max(0, numberValue(product.stock));
      if (item.quantity > stock) {
        conflicts.push({
          productId: item.productId,
          name: product.name || item.cartName,
          requested: item.quantity,
          available: stock,
          missing: false
        });
        return null;
      }

      const price = Math.max(0, numberValue(product.price));
      const discount = Math.min(100, Math.max(0, numberValue(product.discount)));
      const unitPrice = Math.round(price * (100 - discount) / 100);
      return {
        productId: productSnapshot.id,
        quantity: item.quantity,
        unitPrice,
        lineTotal: unitPrice * item.quantity,
        product
      };
    });

    if (conflicts.length) throw stockConflictError(conflicts);

    const total = verifiedItems.reduce((sum, item) => sum + item.lineTotal, 0);
    const updatedAt = new Date().toISOString();
    verifiedItems.forEach(item => {
      const product = item.product;
      transaction.update(doc(db, "products", item.productId), {
        stock: Math.max(0, numberValue(product.stock)) - item.quantity,
        sold: Math.max(0, numberValue(product.sold)) + item.quantity,
        updatedAt
      });
    });

    transaction.set(orderRef, {
      user: {
        uid: orderInput.uid,
        email: orderInput.email,
        username: orderInput.username,
        phone: orderInput.phone,
        address: orderInput.address,
        note: orderInput.note
      },
      uid: orderInput.uid,
      email: orderInput.email,
      username: orderInput.username,
      phone: orderInput.phone,
      address: orderInput.address,
      note: orderInput.note,
      items: verifiedItems,
      total,
      paymentMethod: orderInput.paymentMethod,
      paymentStatus: "Pending",
      status: "Pending",
      createdAt: serverTimestamp(),
      createdAtISO
    });
    return { alreadyExists: false, orderId: orderRef.id, total };
  });

  return result;
}

function firebaseErrorMessage(error) {
  if (error?.code === "cart/insufficient-stock") {
    return `Không thể đặt hàng do thay đổi tồn kho. ${error.message} Giỏ hàng đã được cập nhật theo số lượng mới; vui lòng kiểm tra và thử lại.`;
  }
  if (error?.code === "permission-denied") {
    return "Firebase từ chối cập nhật tồn kho hoặc lưu đơn hàng. Hãy kiểm tra quyền cập nhật products/{id} và tạo tài liệu trong collection orders.";
  }
  if (error?.code === "unavailable" || error?.code === "deadline-exceeded") {
    return "Dịch vụ Firebase tạm thời không khả dụng. Đơn chưa được xác nhận; vui lòng thử lại.";
  }
  if (error?.code === "unauthenticated") {
    return "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại rồi đặt hàng.";
  }
  return error?.message || "Không thể hoàn tất đơn hàng. Vui lòng thử lại.";
}

function refreshCartAfterStockConflict(error) {
  if (!Array.isArray(error.conflicts) || !error.conflicts.length) return;
  const previousCart = cart;
  cart = cart.map(item => {
    const conflict = error.conflicts.find(entry => entry.productId === item.productId);
    if (!conflict) return item;
    const updatedItem = {
      ...item,
      stock: conflict.available,
      unavailable: conflict.missing
    };
    if (conflict.available > 0) {
      updatedItem.quantity = Math.min(item.quantity, conflict.available);
    }
    if (conflict.missing) updatedItem.unavailable = true;
    return updatedItem;
  });
  try {
    saveCart();
    renderCart();
  } catch (storageError) {
    cart = previousCart;
    console.error("Không thể cập nhật giỏ hàng theo tồn kho mới:", storageError);
  }
}

cartItemsElement.addEventListener("click", event => {
  const quantityButton = event.target.closest("[data-quantity]");
  if (quantityButton) {
    const index = Number(quantityButton.dataset.index);
    const item = cart[index];
    if (!item) return;
    const quantityChange = Number(quantityButton.dataset.quantity);
    const nextQuantity = item.quantity + quantityChange;
    if (nextQuantity < 1 || (quantityChange > 0 && nextQuantity > item.stock)) return;
    const previousCart = cart;
    cart = cart.map((cartItem, cartIndex) =>
      cartIndex === index ? { ...cartItem, quantity: nextQuantity } : cartItem
    );
    try {
      saveCart();
      renderCart();
      setCheckoutMessage();
    } catch (error) {
      cart = previousCart;
      console.error("Không thể lưu thay đổi số lượng giỏ hàng:", error);
      showFeedback("Không thể lưu thay đổi vào giỏ hàng. Vui lòng kiểm tra bộ nhớ trình duyệt.", "error");
    }
    return;
  }

  const removeButton = event.target.closest("[data-remove-index]");
  if (removeButton) openRemoveDialog(Number(removeButton.dataset.removeIndex));
});

document.getElementById("clear-cart-button").addEventListener("click", () => openRemoveDialog());
document.getElementById("confirm-remove-button").addEventListener("click", () => {
  const previousCart = cart;
  if (removalTarget === null) {
    cart = [];
  } else {
    cart = cart.filter((_, index) => index !== removalTarget);
  }
  removalTarget = null;
  try {
    saveCart();
    renderCart();
    setCheckoutMessage();
  } catch (error) {
    cart = previousCart;
    console.error("Không thể lưu giỏ hàng sau khi xóa:", error);
    showFeedback("Không thể cập nhật giỏ hàng. Vui lòng thử lại.", "error");
  }
  removeModal.hide();
});

paymentRadios.forEach(radio => {
  radio.addEventListener("change", () => {
    const isCardPayment = radio.checked && radio.value === "card";
    if (isCardPayment) cardDetails.hidden = false;
    if (!isCardPayment && radio.checked) cardDetails.hidden = true;
    setCheckoutMessage();
  });
});

document.getElementById("card-number").addEventListener("input", event => {
  const digits = event.target.value.replace(/\D/g, "").slice(0, 19);
  event.target.value = digits.replace(/(.{4})/g, "$1 ").trim();
});

document.getElementById("card-expiry").addEventListener("input", event => {
  const digits = event.target.value.replace(/\D/g, "").slice(0, 4);
  event.target.value = digits.length > 2 ? `${digits.slice(0, 2)}/${digits.slice(2)}` : digits;
});

document.getElementById("checkout-phone").addEventListener("input", () => setCheckoutMessage());
document.getElementById("checkout-address").addEventListener("input", () => setCheckoutMessage());

checkoutForm.addEventListener("submit", async event => {
  event.preventDefault();
  if (checkoutInProgress) return;
  setCheckoutMessage();
  const paymentMethod = paymentRadios.find(radio => radio.checked)?.value || "cod";
  const validationMessage = validateCheckout(paymentMethod);
  if (validationMessage) {
    setCheckoutMessage(validationMessage, "error");
    return;
  }

  const storedUser = readStoredUser();
  const profileMatches = storedUser?.uid === currentUser.uid;
  const username = profileMatches
    ? storedUser.username || storedUser.displayName
    : currentUser.displayName || currentUser.email?.split("@")[0] || "Khách hàng";
  const orderInput = {
    uid: currentUser.uid,
    email: currentUser.email || (profileMatches ? storedUser.email : "") || "",
    username,
    phone: document.getElementById("checkout-phone").value.trim().replace(/[\s().-]/g, ""),
    address: document.getElementById("checkout-address").value.trim(),
    note: document.getElementById("checkout-note").value.trim(),
    paymentMethod: paymentMethod === "card" ? "Bank card (demo)" : "COD",
    items: cart.map(item => ({ ...item }))
  };

  checkoutInProgress = true;
  checkoutButton.disabled = true;
  setButtonBusy(true);
  try {
    const order = await submitOrder(orderInput);
    cart = [];
    try {
      localStorage.removeItem(CART_KEY);
      localStorage.removeItem(CHECKOUT_INTENT_KEY);
      window.dispatchEvent(new CustomEvent("my-empire:cart-updated", { detail: { cart } }));
    } catch (storageError) {
      console.error("Đã lưu đơn hàng nhưng không thể xóa giỏ hàng trong trình duyệt:", storageError);
    }
    renderCart();
    checkoutForm.reset();
    cardDetails.hidden = true;
    const paymentNotice = paymentMethod === "card"
      ? "Đơn hàng đã được lưu. Thanh toán thẻ đang ở chế độ mô phỏng và chưa phát sinh giao dịch thật."
      : "Đơn hàng đã được lưu. Bạn sẽ thanh toán khi nhận hàng.";
    showFeedback(paymentNotice, "success", order.orderId);
    setCheckoutMessage(order.alreadyExists ? "Đơn hàng này đã được ghi nhận trước đó." : "Đặt hàng thành công.", "success");
  } catch (error) {
    console.error("Không thể hoàn tất đặt hàng:", error);
    if (error?.code === "cart/insufficient-stock") {
      refreshCartAfterStockConflict(error);
    }
    setCheckoutMessage(firebaseErrorMessage(error), "error");
  } finally {
    checkoutInProgress = false;
    setButtonBusy(false);
  }
});

window.addEventListener("storage", event => {
  if (event.key === CART_KEY) updateCartFromStorage();
  if (["currentUser", "current_user", "current_users"].includes(event.key)) renderCustomer();
});

window.addEventListener("my-empire:cart-updated", event => {
  if (!event.detail?.cart) return;
  cart = event.detail.cart;
  renderCart();
});

updateCartFromStorage();
renderCustomer();

onAuthStateChanged(auth, user => {
  currentUser = user;
  authResolved = true;
  renderCustomer();
  renderCart();
});