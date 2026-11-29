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
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><rect width="80" height="80" rx="18" fill="#fff3e5"/><path d="M20 24h40v34H20z" fill="#f06b45" opacity=".22"/><path d="m20 36 20-13 20 13v22H20z" fill="none" stroke="#f06b45" stroke-width="4" stroke-linejoin="round"/><circle cx="40" cy="43" r="6" fill="#ffbf47"/></svg>'
)}`;

const productList = document.getElementById("product-list");
const searchInput = document.getElementById("product-search");
const categoryFilter = document.getElementById("category-filter");
const sortFilter = document.getElementById("sort-filter");
const minimumPriceInput = document.getElementById("price-min");
const maximumPriceInput = document.getElementById("price-max");
const resultCount = document.getElementById("result-count");
const priceMessage = document.getElementById("price-message");
const clearSearchButton = document.getElementById("clear-search");

let products = [];
let toastTimeoutId = 0;
const toast = document.createElement("div");
toast.className = "catalog-toast";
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

function productPrice(product) {
  const price = Math.max(0, numberValue(product.price));
  const discount = Math.min(100, Math.max(0, numberValue(product.discount)));
  return Math.round(price * (100 - discount) / 100);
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

function showToast(message, type = "success") {
  window.clearTimeout(toastTimeoutId);
  toast.classList.toggle("is-error", type === "error");
  toast.innerHTML = `<i class="bi ${type === "error" ? "bi-exclamation-circle-fill" : "bi-check-circle-fill"}" aria-hidden="true"></i><span>${escapeHTML(message)}</span>`;
  toast.classList.add("is-visible");
  toastTimeoutId = window.setTimeout(() => toast.classList.remove("is-visible"), 3000);
}

function setLoading(isLoading) {
  productList.setAttribute("aria-busy", String(isLoading));
}

function showState(icon, title, description, isError = false) {
  setLoading(false);
  productList.innerHTML = `
    <div class="catalog-state ${isError ? "catalog-error" : ""}">
      <i class="bi ${escapeHTML(icon)}" aria-hidden="true"></i>
      <strong>${escapeHTML(title)}</strong>
      ${description ? `<p>${escapeHTML(description)}</p>` : ""}
    </div>`;
}

function updateCategoryOptions() {
  const previousCategory = categoryFilter.value;
  const categories = [...new Set(
    products.map(product => String(product.category || "").trim()).filter(Boolean)
  )].sort((a, b) => a.localeCompare(b, "vi"));

  categoryFilter.replaceChildren(new Option("Tất cả danh mục", ""));
  categories.forEach(category => categoryFilter.add(new Option(category, category)));
  if (categories.includes(previousCategory)) categoryFilter.value = previousCategory;
}

function getVisibleProducts() {
  const keyword = searchInput.value.trim().toLocaleLowerCase("vi");
  const selectedCategory = categoryFilter.value;
  const minimumPrice = minimumPriceInput.value === "" ? null : Number(minimumPriceInput.value);
  const maximumPrice = maximumPriceInput.value === "" ? null : Number(maximumPriceInput.value);

  const visible = products.filter(product => {
    const matchesName = !keyword || String(product.name || "").toLocaleLowerCase("vi").includes(keyword);
    const matchesCategory = !selectedCategory || String(product.category || "") === selectedCategory;
    const currentPrice = productPrice(product);
    const matchesMinimum = minimumPrice === null || currentPrice >= minimumPrice;
    const matchesMaximum = maximumPrice === null || currentPrice <= maximumPrice;
    return matchesName && matchesCategory && matchesMinimum && matchesMaximum;
  });

  switch (sortFilter.value) {
    case "priceAsc":
      visible.sort((a, b) => productPrice(a) - productPrice(b));
      break;
    case "priceDesc":
      visible.sort((a, b) => productPrice(b) - productPrice(a));
      break;
    case "nameAsc":
      visible.sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), "vi"));
      break;
    default:
      visible.sort((a, b) =>
        numberValue(b.rating) - numberValue(a.rating) ||
        numberValue(b.sold) - numberValue(a.sold) ||
        String(b.updatedAt || "").localeCompare(String(a.updatedAt || ""))
      );
  }
  return visible;
}

function renderProduct(product, index) {
  const name = String(product.name || "Sản phẩm My Empire");
  const category = String(product.category || "Chưa phân loại");
  const description = String(product.description || "Món đồ chơi thú vị đang chờ bạn khám phá.");
  const brand = String(product.brand || "");
  const ageRange = String(product.ageRange || "");
  const material = String(product.material || "");
  const stock = Math.max(0, numberValue(product.stock));
  const originalPrice = Math.max(0, numberValue(product.price));
  const discount = Math.min(100, Math.max(0, numberValue(product.discount)));
  const price = productPrice(product);
  const rating = Math.max(0, numberValue(product.rating));
  const imageURL = safeImageURL(product.image);
  const isOutOfStock = stock <= 0;
  const docId = String(product.docId);
  const chips = [
    brand ? `<span class="spec-chip"><i class="bi bi-award" aria-hidden="true"></i>${escapeHTML(brand)}</span>` : "",
    ageRange ? `<span class="spec-chip"><i class="bi bi-balloon" aria-hidden="true"></i>${escapeHTML(ageRange)} tuổi</span>` : "",
    material ? `<span class="spec-chip"><i class="bi bi-box" aria-hidden="true"></i>${escapeHTML(material)}</span>` : ""
  ].filter(Boolean).join("");

  return `
    <article class="product-card" style="animation-delay:${Math.min(index % 8, 7) * 35}ms">
      <div class="product-image-wrap">
        <img src="${escapeHTML(imageURL)}" alt="${escapeHTML(name)}" loading="lazy" decoding="async">
        ${isOutOfStock
          ? '<span class="product-badge is-sold-out">Tạm hết hàng</span>'
          : discount > 0
            ? `<span class="product-badge">-${formatCount(discount)}%</span>`
            : ""}
      </div>
      <div class="product-body">
        <div class="product-meta">
          <span class="product-category" title="${escapeHTML(category)}">${escapeHTML(category)}</span>
          <span class="product-rating" title="Đánh giá ${escapeHTML(rating)} trên 5">
            <i class="bi bi-star-fill" aria-hidden="true"></i>${rating.toLocaleString("vi-VN")}
          </span>
        </div>
        <h3 title="${escapeHTML(name)}">${escapeHTML(name)}</h3>
        <p class="product-description" title="${escapeHTML(description)}">${escapeHTML(description)}</p>
        <div class="product-specs">${chips}</div>
        <div class="product-price-row">
          <div>
            <span class="product-price">${formatCurrency(price)}</span>
            ${discount > 0 ? `<span class="product-old-price">${formatCurrency(originalPrice)}</span>` : ""}
          </div>
          <span class="product-stock ${isOutOfStock ? "is-out" : stock <= 5 ? "is-low" : ""}">
            <i class="bi ${isOutOfStock ? "bi-x-circle" : "bi-check-circle"}" aria-hidden="true"></i>
            ${isOutOfStock ? "Hết hàng" : `Còn ${formatCount(stock)}`}
          </span>
        </div>
        <button class="add-to-cart" type="button" data-add-to-cart="${escapeHTML(docId)}" ${isOutOfStock ? "disabled" : ""}>
          <i class="bi ${isOutOfStock ? "bi-bag-x" : "bi-bag-plus"}" aria-hidden="true"></i>
          <span>${isOutOfStock ? "Tạm hết hàng" : "Thêm vào giỏ hàng"}</span>
        </button>
      </div>
    </article>`;
}

function renderProducts() {
  const minimum = minimumPriceInput.value === "" ? null : Number(minimumPriceInput.value);
  const maximum = maximumPriceInput.value === "" ? null : Number(maximumPriceInput.value);
  if ((minimum !== null && (!Number.isFinite(minimum) || minimum < 0)) ||
      (maximum !== null && (!Number.isFinite(maximum) || maximum < 0))) {
    priceMessage.textContent = "Vui lòng nhập mức giá hợp lệ.";
    resultCount.textContent = `Có ${formatCount(products.length)} sản phẩm`;
    showState("bi-cash-coin", "Khoảng giá chưa hợp lệ", "Giá cần là số không âm.");
    return;
  }
  if (minimum !== null && maximum !== null && minimum > maximum) {
    priceMessage.textContent = "Mức giá tối thiểu không thể lớn hơn mức giá tối đa.";
    resultCount.textContent = `Có ${formatCount(products.length)} sản phẩm`;
    showState("bi-arrow-left-right", "Khoảng giá chưa hợp lệ", "Hãy điều chỉnh lại giá thấp nhất và cao nhất.");
    return;
  }
  priceMessage.textContent = "";

  const visibleProducts = getVisibleProducts();
  resultCount.textContent = `Hiển thị ${formatCount(visibleProducts.length)} / ${formatCount(products.length)} sản phẩm`;
  clearSearchButton.hidden = !searchInput.value;
  setLoading(false);

  if (!visibleProducts.length) {
    showState(
      "bi-search",
      products.length ? "Chưa tìm thấy sản phẩm phù hợp" : "Chưa có sản phẩm",
      products.length
        ? "Thử đổi từ khóa, danh mục hoặc khoảng giá để xem thêm sản phẩm."
        : "Hiện chưa có sản phẩm nào trong bộ sưu tập. Hãy quay lại sau nhé."
    );
    return;
  }

  productList.innerHTML = visibleProducts.map(renderProduct).join("");
}

function readCart() {
  const rawCart = localStorage.getItem(CART_STORAGE_KEY);
  if (!rawCart) return [];
  const cart = JSON.parse(rawCart);
  if (!Array.isArray(cart)) {
    throw new TypeError("Dữ liệu giỏ hàng trong localStorage không đúng định dạng mảng.");
  }
  return cart;
}

function updateCartBadge(cart = readCart()) {
  const count = cart.reduce((total, item) => total + Math.max(0, numberValue(item.quantity)), 0);
  const badge = document.querySelector(".cart-count");
  const cartLink = document.querySelector('a[href="cart.html"]');
  if (!badge || !cartLink) return;
  badge.textContent = count > 99 ? "99+" : String(count);
  badge.setAttribute("aria-label", `${formatCount(count)} sản phẩm trong giỏ`);
  cartLink.setAttribute("aria-label", `Giỏ hàng, ${formatCount(count)} sản phẩm`);
}

function addProductToCart(product) {
  let cart;
  try {
    cart = readCart();
  } catch (error) {
    console.error("Không thể đọc giỏ hàng đã lưu:", error);
    showToast("Không thể đọc giỏ hàng. Dữ liệu trong trình duyệt không hợp lệ.", "error");
    return;
  }

  const docId = String(product.docId);
  const existingItem = cart.find(item =>
    String(item.productId ?? item.docId ?? item.id) === docId
  );
  const existingQuantity = existingItem ? Math.max(0, numberValue(existingItem.quantity)) : 0;
  const stock = Math.max(0, numberValue(product.stock));
  if (existingQuantity >= stock) {
    showToast("Bạn đã thêm tối đa số lượng sản phẩm hiện có.", "error");
    return;
  }

  if (existingItem) {
    existingItem.quantity = existingQuantity + 1;
    existingItem.stock = stock;
    existingItem.price = productPrice(product);
  } else {
    cart.push({
      productId: docId,
      id: product.id ?? docId,
      name: String(product.name || "Sản phẩm My Empire"),
      price: productPrice(product),
      originalPrice: Math.max(0, numberValue(product.price)),
      discount: Math.min(100, Math.max(0, numberValue(product.discount))),
      image: safeImageURL(product.image),
      quantity: 1,
      stock,
      category: String(product.category || "")
    });
  }

  try {
    localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    window.dispatchEvent(new CustomEvent("my-empire:cart-updated", { detail: { cart } }));
    updateCartBadge(cart);
    showToast(`Đã thêm “${product.name || "sản phẩm"}” vào giỏ hàng.`);
  } catch (error) {
    console.error("Không thể lưu giỏ hàng:", error);
    showToast("Không thể lưu giỏ hàng. Vui lòng kiểm tra dung lượng trình duyệt.", "error");
  }
}

productList.addEventListener("click", event => {
  const addButton = event.target.closest("[data-add-to-cart]");
  if (!addButton || addButton.disabled) return;
  const product = products.find(item => String(item.docId) === addButton.dataset.addToCart);
  if (!product) {
    showToast("Không tìm thấy sản phẩm. Danh sách có thể vừa được cập nhật.", "error");
    return;
  }
  addProductToCart(product);
});

productList.addEventListener("error", event => {
  const image = event.target;
  if (image instanceof HTMLImageElement && image.src !== FALLBACK_IMAGE) {
    image.src = FALLBACK_IMAGE;
    image.classList.add("image-placeholder");
    image.alt = "Ảnh sản phẩm không khả dụng";
  }
}, true);

searchInput.addEventListener("input", renderProducts);
categoryFilter.addEventListener("change", renderProducts);
sortFilter.addEventListener("change", renderProducts);
minimumPriceInput.addEventListener("input", renderProducts);
maximumPriceInput.addEventListener("input", renderProducts);
clearSearchButton.addEventListener("click", () => {
  searchInput.value = "";
  searchInput.focus();
  renderProducts();
});

document.getElementById("reset-filters").addEventListener("click", () => {
  searchInput.value = "";
  categoryFilter.value = "";
  sortFilter.value = "featured";
  minimumPriceInput.value = "";
  maximumPriceInput.value = "";
  renderProducts();
});

window.addEventListener("storage", event => {
  if (event.key !== CART_STORAGE_KEY) return;
  try {
    updateCartBadge();
  } catch (error) {
    console.error("Không thể đồng bộ giỏ hàng trên trang này:", error);
  }
});

window.addEventListener("my-empire:cart-updated", event => {
  try {
    updateCartBadge(event.detail?.cart);
  } catch (error) {
    console.error("Không thể cập nhật số lượng giỏ hàng:", error);
  }
});

try {
  updateCartBadge();
} catch (error) {
  console.error("Không thể khởi tạo số lượng giỏ hàng:", error);
  showToast("Giỏ hàng đã lưu không đúng định dạng. Hãy xóa dữ liệu “cart” trong localStorage để tiếp tục.", "error");
}

onSnapshot(productsCollection, snapshot => {
  products = snapshot.docs.map(documentSnapshot => ({
    docId: documentSnapshot.id,
    ...documentSnapshot.data()
  }));
  updateCategoryOptions();
  renderProducts();
}, error => {
  console.error("Không thể tải sản phẩm từ Firestore:", error);
  resultCount.textContent = "Không tải được sản phẩm";
  showState(
    "bi-wifi-off",
    "Chưa thể kết nối cửa hàng",
    "Vui lòng kiểm tra kết nối mạng hoặc quyền đọc collection products trong Firebase Firestore rồi thử tải lại trang.",
    true
  );
});