(function () {
  "use strict";

  const header = document.getElementById("site-header");
  const footer = document.getElementById("site-footer");

  if (!header || !footer) {
    throw new Error("Không tìm thấy vùng hiển thị header hoặc footer.");
  }

  const logo = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E%3Cdefs%3E%3ClinearGradient id='g' x1='0' y1='0' x2='1' y2='1'%3E%3Cstop stop-color='%23ffbf47'/%3E%3Cstop offset='1' stop-color='%23f06b45'/%3E%3C/linearGradient%3E%3C/defs%3E%3Ccircle cx='50' cy='50' r='50' fill='url(%23g)'/%3E%3Cpath d='M18 37l17 14 15-22 15 22 17-14-7 38H25z' fill='%23fffaf4'/%3E%3Ccircle cx='50' cy='65' r='5' fill='%23f06b45'/%3E%3C/svg%3E";

  header.innerHTML = `
    <nav class="navbar navbar-expand-lg site-header" aria-label="Điều hướng chính">
      <div class="container header-container">
        <a class="brand-link" href="index.html" aria-label="My Empire - Trang chủ">
          <img class="brand-logo" src="${logo}" alt="Logo My Empire">
          <span class="brand-name">My <span>Empire</span></span>
        </a>

        <div class="header-actions d-flex align-items-center order-lg-3">
          <a class="icon-link" href="cart.html" aria-label="Giỏ hàng">
            <i class="bi bi-bag" aria-hidden="true"></i>
            <span class="cart-count" aria-label="0 sản phẩm trong giỏ">0</span>
          </a>
          <div class="dropdown">
            <button class="icon-link account-menu-toggle" type="button" data-bs-toggle="dropdown" aria-expanded="false" aria-label="Tài khoản và lịch sử mua hàng" title="Tài khoản">
              <i class="bi bi-person" aria-hidden="true"></i>
            </button>
            <ul class="dropdown-menu dropdown-menu-end account-menu">
              <li><a class="dropdown-item" href="account.html"><i class="bi bi-person me-2" aria-hidden="true"></i>Tài khoản</a></li>
              <li><a class="dropdown-item" href="purchase-history.html"><i class="bi bi-clock-history me-2" aria-hidden="true"></i>Lịch sử mua hàng</a></li>
            </ul>
          </div>
          <button class="theme-toggle" type="button" aria-label="Chuyển sang giao diện tối" title="Đổi giao diện">
            <i class="bi bi-moon-stars-fill" aria-hidden="true"></i>
          </button>
          <button class="navbar-toggler" type="button" data-bs-toggle="collapse" data-bs-target="#main-navigation" aria-controls="main-navigation" aria-expanded="false" aria-label="Mở menu">
            <i class="bi bi-list" aria-hidden="true"></i>
          </button>
        </div>

        <div class="collapse navbar-collapse order-lg-2" id="main-navigation">
          <ul class="navbar-nav main-nav ms-lg-auto me-lg-3">
            <li class="nav-item"><a class="nav-link" href="index.html">Trang chủ</a></li>
            <li class="nav-item"><a class="nav-link" href="products.html">Sản phẩm</a></li>
            <li class="nav-item"><a class="nav-link" href="about.html">Giới thiệu</a></li>
            <li class="nav-item"><a class="nav-link" href="services.html">Dịch vụ</a></li>
          </ul>
        </div>
      </div>
    </nav>
  `;

  function updateCartCount(cart) {
    const cartItems = cart || (() => {
      const savedCart = localStorage.getItem("cart");
      if (!savedCart) return [];
      const parsedCart = JSON.parse(savedCart);
      if (!Array.isArray(parsedCart)) {
        throw new TypeError("Dữ liệu giỏ hàng trong localStorage không đúng định dạng mảng.");
      }
      return parsedCart;
    })();
    const count = cartItems.reduce((total, item) =>
      total + Math.max(0, Number(item.quantity) || 0), 0);
    const badge = header.querySelector(".cart-count");
    const cartLink = header.querySelector('a[href="cart.html"]');
    badge.textContent = count > 99 ? "99+" : String(count);
    badge.setAttribute("aria-label", `${count} sản phẩm trong giỏ`);
    cartLink.setAttribute("aria-label", `Giỏ hàng, ${count} sản phẩm`);
  }

  try {
    updateCartCount();
  } catch (error) {
    console.error("Không thể đọc số lượng sản phẩm trong giỏ hàng:", error);
    updateCartCount([]);
  }

  window.addEventListener("my-empire:cart-updated", event => {
    try {
      updateCartCount(event.detail?.cart);
    } catch (error) {
      console.error("Không thể đồng bộ số lượng giỏ hàng:", error);
    }
  });

  window.addEventListener("storage", event => {
    if (event.key !== "cart") return;
    try {
      updateCartCount();
    } catch (error) {
      console.error("Không thể đồng bộ số lượng giỏ hàng giữa các trang:", error);
    }
  });

  footer.innerHTML = `
    <div class="footer">
      <div class="container footer-main">
        <div class="row g-4 g-lg-5">
          <div class="col-12 col-lg-4">
            <a class="brand-link footer-brand" href="index.html">
              <img class="brand-logo" src="${logo}" alt="" aria-hidden="true">
              <span class="brand-name">My <span>Empire</span></span>
            </a>
            <p class="footer-description">Mỗi món đồ chơi là một thế giới nhỏ. Cùng bé khám phá, sáng tạo và lưu giữ những khoảnh khắc tuổi thơ thật vui.</p>
            <div class="social-links" aria-label="Mạng xã hội">
              <a class="social-link" href="https://www.facebook.com/" aria-label="Facebook"><i class="bi bi-facebook" aria-hidden="true"></i></a>
              <a class="social-link" href="https://www.instagram.com/" aria-label="Instagram"><i class="bi bi-instagram" aria-hidden="true"></i></a>
              <a class="social-link" href="https://www.tiktok.com/" aria-label="TikTok"><i class="bi bi-tiktok" aria-hidden="true"></i></a>
            </div>
          </div>

          <div class="col-6 col-lg-2">
            <h2 class="footer-title">Khám phá</h2>
            <ul class="footer-links">
              <li><a href="index.html">Trang chủ</a></li>
              <li><a href="products.html">Sản phẩm</a></li>
              <li><a href="about.html">Về My Empire</a></li>
              <li><a href="services.html">Dịch vụ</a></li>
            </ul>
          </div>

          <div class="col-6 col-lg-2">
            <h2 class="footer-title">Hỗ trợ</h2>
            <ul class="footer-links">
              <li><a href="purchase-guide.html">Hướng dẫn mua hàng</a></li>
              <li><a href="shipping.html">Giao hàng &amp; vận chuyển</a></li>
              <li><a href="returns.html">Chính sách đổi trả</a></li>
              <li><a href="faq.html">Câu hỏi thường gặp</a></li>
              <li><a href="purchase-history.html">Lịch sử mua hàng</a></li>
            </ul>
          </div>

          <div class="col-12 col-lg-4">
            <h2 class="footer-title">Kết nối với chúng tôi</h2>
            <div class="footer-contact mb-4">
              <span><i class="bi bi-geo-alt" aria-hidden="true"></i> TP. Hồ Chí Minh, Việt Nam</span>
              <a href="tel:+842812345678"><i class="bi bi-telephone" aria-hidden="true"></i> 028 1234 5678</a>
              <a href="mailto:hello@myempire.vn"><i class="bi bi-envelope" aria-hidden="true"></i> hello@myempire.vn</a>
            </div>
            <h2 class="footer-title mb-2">Nhận tin vui mỗi tuần</h2>
            <form class="newsletter-form" id="newsletter-form">
              <label class="visually-hidden" for="newsletter-email">Địa chỉ email</label>
              <input id="newsletter-email" name="email" type="email" placeholder="Email của bạn" autocomplete="email" required>
              <button type="submit" aria-label="Đăng ký nhận tin"><i class="bi bi-arrow-right" aria-hidden="true"></i></button>
            </form>
            <p class="newsletter-message" id="newsletter-message" aria-live="polite"></p>
          </div>
        </div>
      </div>
      <div class="footer-bottom">
        <div class="container d-flex justify-content-between align-items-center">
          <p>© <span id="current-year"></span> My Empire. Mọi quyền được bảo lưu.</p>
          <p>Được tạo nên với <i class="bi bi-heart-fill text-danger" aria-label="tình yêu"></i> dành cho tuổi thơ.</p>
        </div>
      </div>
    </div>
  `;

  const themeButton = header.querySelector(".theme-toggle");
  const themeIcon = themeButton.querySelector("i");
  const storedTheme = localStorage.getItem("my-empire-theme");
  const systemPrefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;

  function applyTheme(theme) {
    document.documentElement.dataset.theme = theme;
    const isDark = theme === "dark";
    themeIcon.className = isDark ? "bi bi-sun-fill" : "bi bi-moon-stars-fill";
    themeButton.setAttribute("aria-label", isDark ? "Chuyển sang giao diện sáng" : "Chuyển sang giao diện tối");
    document.querySelector('meta[name="theme-color"]').setAttribute("content", isDark ? "#171622" : "#fffaf4");
  }

  applyTheme(storedTheme === "light" || storedTheme === "dark" ? storedTheme : (systemPrefersDark ? "dark" : "light"));

  themeButton.addEventListener("click", function () {
    const nextTheme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    localStorage.setItem("my-empire-theme", nextTheme);
    applyTheme(nextTheme);
  });

  const headerNav = header.querySelector(".site-header");
  function updateHeaderShadow() {
    headerNav.classList.toggle("is-scrolled", window.scrollY > 8);
  }
  updateHeaderShadow();
  window.addEventListener("scroll", updateHeaderShadow, { passive: true });

  header.querySelectorAll(".main-nav .nav-link").forEach(function (link) {
    link.addEventListener("click", function () {
      const menu = document.getElementById("main-navigation");
      if (window.innerWidth < 992 && menu.classList.contains("show")) {
        bootstrap.Collapse.getOrCreateInstance(menu).hide();
      }
    });
  });

  document.getElementById("current-year").textContent = new Date().getFullYear();

  document.getElementById("newsletter-form").addEventListener("submit", function (event) {
    event.preventDefault();
    const emailInput = document.getElementById("newsletter-email");
    if (!emailInput.reportValidity()) return;
    document.getElementById("newsletter-message").textContent = "Cảm ơn bạn! Tính năng đăng ký sẽ sớm được cập nhật.";
    emailInput.value = "";
  });
})();