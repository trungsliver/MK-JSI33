import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js";
import {
  getFirestore,
  collection,
  onSnapshot
} from "https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js";
import { firebaseConfig } from "./firebase-config.js";

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const productsCollection = collection(db, "products");
const CART_STORAGE_KEY = "cart";
const FALLBACK_IMAGE = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><rect width="80" height="80" rx="18" fill="#fff3e5"/><path d="m20 36 20-13 20 13v22H20z" fill="none" stroke="#f06b45" stroke-width="4" stroke-linejoin="round"/><circle cx="40" cy="43" r="6" fill="#ffbf47"/></svg>'
)}`;
const HOME_SECTIONS = [
  { elementId: "hot-products", title: "Chưa có sản phẩm hot", description: "Các sản phẩm được yêu thích sẽ xuất hiện tại đây." },
  { elementId: "new-products", title: "Chưa có sản phẩm mới", description: "Sản phẩm mới sẽ xuất hiện tại đây." },
  { elementId: "discount-products", title: "Chưa có ưu đãi", description: "Các sản phẩm đang giảm giá sẽ xuất hiện tại đây." }
];

const sectionElements = HOME_SECTIONS.map(section => ({
  ...section,
  element: document.getElementById(section.elementId)
}));
let products = [];
let toastTimeoutId = 0;
const toast = document.createElement("div");
toast.className = "home-toast";
toast.setAttribute("role", "status");
toast.setAttribute("aria-live", "polite");
document.body.append(toast);

function escapeHTML(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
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

function numberValue(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function discountPercent(product) {
  return Math.min(100, Math.max(0, numberValue(product.discount)));
}

function currentPrice(product) {
  const price = Math.max(0, numberValue(product.price));
  return Math.round(price * (100 - discountPercent(product)) / 100);
}

function formatCurrency(value) {
  return new Intl.NumberFormat("vi-VN", {
    style: "currency",
    currency: "VND",
    maximumFractionDigits: 0
  }).format(value);
}

function formatCount(value) {
  return new Intl.NumberFormat("vi-VN").format(value);
}

function dateValue(value) {
  if (!value) return 0;
  if (typeof value.toMillis === "function") return value.toMillis();
  if (typeof value.toDate === "function") return value.toDate().getTime();
  if (typeof value === "number") return value;
  const parsed = Date.parse(String(value));
  return Number.isFinite(parsed) ? parsed : 0;
}

function showToast(message, type = "success") {
  window.clearTimeout(toastTimeoutId);
  toast.classList.toggle("is-error", type === "error");
  toast.innerHTML = `<i class="bi ${type === "error" ? "bi-exclamation-circle-fill" : "bi-check-circle-fill"}" aria-hidden="true"></i><span>${escapeHTML(message)}</span>`;
  toast.classList.add("is-visible");
  toastTimeoutId = window.setTimeout(() => toast.classList.remove("is-visible"), 3000);
}

function showRowState(section, title, description, error = false) {
  section.element.setAttribute("aria-busy", "false");
  section.element.innerHTML = `
    <div class="home-row-state ${error ? "is-error" : ""}">
      <i class="bi ${error ? "bi-wifi-off" : "bi-box-seam"}" aria-hidden="true"></i>
      <span><strong>${escapeHTML(title)}</strong>${description ? `<br>${escapeHTML(description)}` : ""}</span>
    </div>`;
}

function renderProductCard(product, sectionType, index) {
  const name = String(product.name || "Sản phẩm My Empire");
  const category = String(product.category || "Đồ chơi");
  const description = String(product.description || "Món đồ chơi thú vị đang chờ bạn khám phá.");
  const stock = Math.max(0, numberValue(product.stock));
  const price = Math.max(0, numberValue(product.price));
  const discount = discountPercent(product);
  const isOutOfStock = stock <= 0;
  const specs = [product.brand, product.ageRange ? `${product.ageRange} tuổi` : "", product.material]
    .filter(Boolean)
    .slice(0, 2)
    .map(spec => `<span class="home-spec">${escapeHTML(spec)}</span>`)
    .join("");
  const badge = sectionType === "discount"
    ? `<span class="home-discount-badge">-${formatCount(discount)}%</span>`
    : sectionType === "new"
      ? '<span class="home-tag-badge">Mới</span>'
      : "";

  return `
    <article class="home-product-card" style="animation-delay:${Math.min(index, 7) * 35}ms">
      <div class="home-card-image">
        <img src="${escapeHTML(safeImageURL(product.image))}" alt="${escapeHTML(name)}" loading="lazy" decoding="async">
        ${badge}
      </div>
      <div class="home-card-body">
        <span class="home-card-category">${escapeHTML(category)}</span>
        <h3 title="${escapeHTML(name)}">${escapeHTML(name)}</h3>
        <p class="home-card-description" title="${escapeHTML(description)}">${escapeHTML(description)}</p>
        <div class="home-card-specs">${specs}</div>
        <div class="home-card-price">
          <div>
            <span class="home-current-price">${formatCurrency(currentPrice(product))}</span>
            ${discount > 0 ? `<span class="home-old-price">${formatCurrency(price)}</span>` : ""}
          </div>
          <span class="home-stock ${isOutOfStock ? "is-out" : stock <= 5 ? "is-low" : ""}">
            ${isOutOfStock ? "Hết hàng" : `Còn ${formatCount(stock)}`}
          </span>
        </div>
        <button class="home-add-to-cart" type="button" data-home-add="${escapeHTML(product.docId)}" ${isOutOfStock ? "disabled" : ""}>
          <i class="bi ${isOutOfStock ? "bi-bag-x" : "bi-bag-plus"}" aria-hidden="true"></i>
          <span>${isOutOfStock ? "Tạm hết hàng" : "Thêm vào giỏ hàng"}</span>
        </button>
      </div>
    </article>`;
}

function renderSection(section, list, sectionType) {
  if (!list.length) {
    showRowState(section, section.title, section.description);
    return;
  }
  section.element.setAttribute("aria-busy", "false");
  section.element.innerHTML = list.map((product, index) => renderProductCard(product, sectionType, index)).join("");
}

function renderHomeProducts() {
  const sortedByHot = [...products].sort((a, b) =>
    numberValue(b.sold) - numberValue(a.sold) ||
    numberValue(b.rating) - numberValue(a.rating) ||
    dateValue(b.updatedAt) - dateValue(a.updatedAt)
  );
  const sortedByNew = [...products].sort((a, b) =>
    dateValue(b.createdAt || b.updatedAt) - dateValue(a.createdAt || a.updatedAt)
  );
  const sortedByDiscount = products
    .filter(product => discountPercent(product) > 0)
    .sort((a, b) => discountPercent(b) - discountPercent(a));

  renderSection(sectionElements[0], sortedByHot.slice(0, 10), "hot");
  renderSection(sectionElements[1], sortedByNew.slice(0, 10), "new");
  renderSection(sectionElements[2], sortedByDiscount.slice(0, 10), "discount");
}

function readCart() {
  const savedCart = localStorage.getItem(CART_STORAGE_KEY);
  if (!savedCart) return [];
  const cart = JSON.parse(savedCart);
  if (!Array.isArray(cart)) {
    throw new TypeError("Dữ liệu giỏ hàng trong localStorage không đúng định dạng mảng.");
  }
  return cart;
}

function addToCart(product) {
  let cart;
  try {
    cart = readCart();
  } catch (error) {
    console.error("Không thể đọc giỏ hàng đã lưu:", error);
    showToast("Không thể đọc giỏ hàng. Dữ liệu trong trình duyệt không hợp lệ.", "error");
    return;
  }

  const productId = String(product.docId);
  const existingItem = cart.find(item =>
    String(item.productId ?? item.docId ?? item.id) === productId
  );
  const quantity = existingItem ? Math.max(0, numberValue(existingItem.quantity)) : 0;
  const stock = Math.max(0, numberValue(product.stock));
  if (quantity >= stock) {
    showToast("Bạn đã thêm tối đa số lượng sản phẩm hiện có.", "error");
    return;
  }

  if (existingItem) {
    existingItem.quantity = quantity + 1;
    existingItem.stock = stock;
    existingItem.price = currentPrice(product);
  } else {
    cart.push({
      productId,
      id: product.id ?? productId,
      name: String(product.name || "Sản phẩm My Empire"),
      price: currentPrice(product),
      originalPrice: Math.max(0, numberValue(product.price)),
      discount: discountPercent(product),
      image: safeImageURL(product.image),
      quantity: 1,
      stock,
      category: String(product.category || "")
    });
  }

  try {
    localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    window.dispatchEvent(new CustomEvent("my-empire:cart-updated", { detail: { cart } }));
    showToast(`Đã thêm “${product.name || "sản phẩm"}” vào giỏ hàng.`);
  } catch (error) {
    console.error("Không thể lưu giỏ hàng:", error);
    showToast("Không thể lưu giỏ hàng. Vui lòng kiểm tra dung lượng trình duyệt.", "error");
  }
}

sectionElements.forEach(section => {
  section.element.addEventListener("click", event => {
    const button = event.target.closest("[data-home-add]");
    if (!button || button.disabled) return;
    const product = products.find(item => String(item.docId) === button.dataset.homeAdd);
    if (!product) {
      showToast("Không tìm thấy sản phẩm. Danh sách có thể vừa được cập nhật.", "error");
      return;
    }
    addToCart(product);
  });

  section.element.addEventListener("error", event => {
    const image = event.target;
    if (image instanceof HTMLImageElement && image.src !== FALLBACK_IMAGE) {
      image.src = FALLBACK_IMAGE;
      image.alt = "Ảnh sản phẩm không khả dụng";
    }
  }, true);
});

document.querySelectorAll("[data-scroll-row]").forEach(button => {
  button.addEventListener("click", () => {
    const row = document.getElementById(button.dataset.scrollRow);
    const direction = Number(button.dataset.direction) || 1;
    const card = row.querySelector(".home-product-card");
    const distance = card ? card.getBoundingClientRect().width + 17 : row.clientWidth * 0.8;
    row.scrollBy({ left: direction * distance * 2, behavior: "smooth" });
  });
});

window.addEventListener("storage", event => {
  if (event.key !== CART_STORAGE_KEY) return;
  try {
    window.dispatchEvent(new CustomEvent("my-empire:cart-updated", { detail: { cart: readCart() } }));
  } catch (error) {
    console.error("Không thể đồng bộ giỏ hàng trên trang chủ:", error);
    showToast("Dữ liệu giỏ hàng trong trình duyệt không hợp lệ.", "error");
  }
});

onSnapshot(productsCollection, snapshot => {
  products = snapshot.docs.map(documentSnapshot => ({
    ...documentSnapshot.data(),
    docId: documentSnapshot.id
  }));
  renderHomeProducts();
}, error => {
  console.error("Không thể tải sản phẩm trang chủ từ Firestore:", error);
  sectionElements.forEach(section => {
    showRowState(
      section,
      "Chưa thể tải sản phẩm",
      "Vui lòng kiểm tra kết nối mạng hoặc quyền đọc collection products trong Firebase Firestore.",
      true
    );
  });
});