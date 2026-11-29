import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js";
import {
  getAuth,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  GoogleAuthProvider,
  signInWithPopup,
  onAuthStateChanged,
  signOut
} from "https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js";
import {
  getFirestore,
  doc,
  getDoc,
  runTransaction,
  setDoc
} from "https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js";
import { firebaseConfig } from "./firebase-config.js";

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const googleProvider = new GoogleAuthProvider();
const STORAGE_KEY = "current_user";
const LEGACY_STORAGE_KEY = "current_users";
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_PATTERN = /^(?:0|\+?84)(?:3[2-9]|5[25689]|7[06-9]|8[1-9]|9[0-9])\d{7}$/;
const PASSWORD_PATTERN = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{6,}$/;
const PANELS = ["login-panel", "register-panel", "profile-panel"];

let registrationInProgress = false;
let profileRequestId = 0;
let currentProfile = null;

const element = id => document.getElementById(id);

function showPanel(panelName) {
  PANELS.forEach(panelId => {
    element(panelId).hidden = panelId !== `${panelName}-panel`;
  });
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function setMessage(id, message = "", type = "") {
  const messageElement = element(id);
  messageElement.textContent = message;
  messageElement.classList.toggle("is-error", type === "error");
  messageElement.classList.toggle("is-success", type === "success");
}

function setBusy(button, busy, busyText = "Đang xử lý...") {
  if (!button) return;
  if (busy) {
    button.dataset.originalContent = button.innerHTML;
    button.disabled = true;
    button.innerHTML = `<span class="spinner-border spinner-border-sm" aria-hidden="true"></span><span>${busyText}</span>`;
    return;
  }
  button.disabled = false;
  if (button.dataset.originalContent) {
    button.innerHTML = button.dataset.originalContent;
    delete button.dataset.originalContent;
  }
}

function normalizedUsername(username) {
  return username.trim().normalize("NFC").toLocaleLowerCase("vi");
}

function usernameDocument(username) {
  return doc(db, "usernames", encodeURIComponent(normalizedUsername(username)));
}

function readStoredUser() {
  for (const key of [STORAGE_KEY, LEGACY_STORAGE_KEY]) {
    try {
      const value = localStorage.getItem(key);
      if (!value) continue;
      const user = JSON.parse(value);
      if (user && typeof user === "object" && user.uid) return user;
      localStorage.removeItem(key);
    } catch (error) {
      localStorage.removeItem(key);
      console.warn("Không thể đọc phiên tài khoản đã lưu.", error);
    }
  }
  return null;
}

function storeCurrentUser(user) {
  const sessionUser = {
    uid: user.uid,
    username: user.username || "",
    email: user.email || "",
    sdt: user.sdt || "",
    dob: user.dob || "",
    last_login: user.last_login || ""
  };
  const value = JSON.stringify(sessionUser);
  localStorage.setItem(STORAGE_KEY, value);
  localStorage.setItem(LEGACY_STORAGE_KEY, value);
}

function clearStoredUser() {
  localStorage.removeItem(STORAGE_KEY);
  localStorage.removeItem(LEGACY_STORAGE_KEY);
}

function getAge(dateValue) {
  if (!dateValue) return -1;
  const [year, month, day] = dateValue.split("-").map(Number);
  const today = new Date();
  let age = today.getFullYear() - year;
  if (today.getMonth() + 1 < month || (today.getMonth() + 1 === month && today.getDate() < day)) {
    age -= 1;
  }
  return age;
}

function validateEmail(email) {
  return EMAIL_PATTERN.test(email);
}

function validatePhone(phone) {
  const cleaned = phone.replace(/[\s().-]/g, "");
  return PHONE_PATTERN.test(cleaned);
}

async function usernameIsAvailable(username, exceptUid = "") {
  const usernameSnapshot = await getDoc(usernameDocument(username));
  return !usernameSnapshot.exists() || usernameSnapshot.data().uid === exceptUid;
}

function usernameTakenError() {
  const error = new Error("Tên người dùng này đã được sử dụng.");
  error.code = "username/taken";
  return error;
}

async function saveProfileWithUniqueUsername(authUser, profile, previousUsername = "") {
  const nextUsernameRef = usernameDocument(profile.username);
  const previousUsernameRef = previousUsername ? usernameDocument(previousUsername) : null;
  const userRef = doc(db, "users", authUser.uid);

  await runTransaction(db, async transaction => {
    const nextUsernameSnapshot = await transaction.get(nextUsernameRef);
    if (nextUsernameSnapshot.exists() && nextUsernameSnapshot.data().uid !== authUser.uid) {
      throw usernameTakenError();
    }

    let previousUsernameSnapshot = null;
    if (previousUsernameRef && previousUsernameRef.path !== nextUsernameRef.path) {
      previousUsernameSnapshot = await transaction.get(previousUsernameRef);
    }
    if (previousUsernameSnapshot?.exists() && previousUsernameSnapshot.data().uid === authUser.uid) {
      transaction.delete(previousUsernameRef);
    }

    transaction.set(nextUsernameRef, {
      uid: authUser.uid,
      username: profile.username,
      usernameNormalized: normalizedUsername(profile.username),
      updatedAt: new Date().toISOString()
    });
    transaction.set(userRef, profile, { merge: true });
  });
}

function profileFromDocument(authUser, data, lastLogin) {
  return {
    uid: authUser.uid,
    username: data.username || authUser.displayName || authUser.email?.split("@")[0] || "Thành viên",
    email: authUser.email || data.email || "",
    sdt: data.sdt || data.phone || "",
    dob: data.dob || "",
    last_login: lastLogin || data.last_login || ""
  };
}

function generatedUsername(authUser) {
  const base = (authUser.email?.split("@")[0] || "thanhvien")
    .replace(/[^a-zA-Z0-9_.-]/g, "")
    .slice(0, 20) || "thanhvien";
  return `${base}_${authUser.uid.slice(0, 5)}`;
}

async function ensureProfile(authUser) {
  const userRef = doc(db, "users", authUser.uid);
  const snapshot = await getDoc(userRef);
  if (snapshot.exists()) {
    return profileFromDocument(authUser, snapshot.data());
  }

  const username = generatedUsername(authUser);
  const profile = {
    username,
    usernameNormalized: normalizedUsername(username),
    email: authUser.email || "",
    sdt: authUser.phoneNumber || "",
    dob: "",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    last_login: ""
  };
  await saveProfileWithUniqueUsername(authUser, profile);
  return profileFromDocument(authUser, profile);
}

function formatDate(value) {
  if (!value) return "Chưa cập nhật";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Chưa cập nhật";
  return new Intl.DateTimeFormat("vi-VN", {
    dateStyle: "medium",
    timeStyle: "short"
  }).format(date);
}

function renderProfile(user) {
  currentProfile = user;
  element("profile-name").textContent = user.username || "Thành viên My Empire";
  element("profile-email").textContent = user.email || "Chưa cập nhật email";
  element("profile-avatar").textContent = (user.username || user.email || "M").trim().charAt(0).toLocaleUpperCase("vi");
  element("profile-username").textContent = user.username || "Chưa cập nhật";
  element("profile-phone").textContent = user.sdt || "Chưa cập nhật";
  element("profile-dob").textContent = user.dob ? new Intl.DateTimeFormat("vi-VN").format(new Date(`${user.dob}T00:00:00`)) : "Chưa cập nhật";
  element("profile-last-login").textContent = formatDate(user.last_login);
  element("edit-username").value = user.username || "";
  element("edit-phone").value = user.sdt || "";
  element("edit-dob").value = user.dob || "";
}

function showFirebaseError(targetId, error, action) {
  const messages = {
    "auth/email-already-in-use": "Email này đã được đăng ký. Hãy đăng nhập hoặc dùng email khác.",
    "auth/invalid-email": "Địa chỉ email chưa đúng định dạng.",
    "auth/invalid-credential": "Email hoặc mật khẩu chưa chính xác.",
    "auth/user-not-found": "Chưa tìm thấy tài khoản với email này.",
    "auth/wrong-password": "Mật khẩu chưa chính xác.",
    "auth/weak-password": "Mật khẩu cần có ít nhất 6 ký tự.",
    "auth/too-many-requests": "Bạn thao tác quá nhiều lần. Vui lòng thử lại sau.",
    "auth/popup-closed-by-user": "Bạn đã đóng cửa sổ đăng nhập Google.",
    "auth/popup-blocked": "Trình duyệt đã chặn cửa sổ Google. Hãy cho phép cửa sổ bật lên rồi thử lại.",
    "auth/account-exists-with-different-credential": "Email này đã được đăng ký bằng một phương thức đăng nhập khác.",
    "auth/network-request-failed": "Không thể kết nối mạng. Vui lòng kiểm tra kết nối và thử lại.",
    "username/taken": "Tên người dùng này vừa được người khác đăng ký. Hãy chọn tên khác.",
    "permission-denied": "Firebase từ chối thao tác. Hãy kiểm tra quyền truy cập Firestore.",
    "unavailable": "Dịch vụ tạm thời không khả dụng. Vui lòng thử lại."
  };
  const message = messages[error?.code] || `Không thể ${action}. ${error?.message || "Vui lòng thử lại."}`;
  setMessage(targetId, message, "error");
  console.error(`Lỗi khi ${action}:`, error);
}

document.querySelectorAll("[data-show-panel]").forEach(button => {
  button.addEventListener("click", () => {
    setMessage("login-message");
    setMessage("register-message");
    showPanel(button.dataset.showPanel);
  });
});

document.querySelectorAll("[data-password-toggle]").forEach(button => {
  button.addEventListener("click", () => {
    const input = element(button.dataset.passwordToggle);
    const showPassword = input.type === "password";
    input.type = showPassword ? "text" : "password";
    button.setAttribute("aria-label", showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu");
    button.innerHTML = `<i class="bi ${showPassword ? "bi-eye-slash" : "bi-eye"}" aria-hidden="true"></i>`;
  });
});

element("register-form").addEventListener("submit", async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const submitButton = form.querySelector('button[type="submit"]');
  const username = element("register-username").value.trim();
  const email = element("register-email").value.trim();
  const phone = element("register-phone").value.trim();
  const dob = element("register-dob").value;
  const password = element("register-password").value;
  const confirmPassword = element("register-confirm-password").value;

  setMessage("register-message");
  if (username.length < 3) {
    setMessage("register-message", "Tên người dùng cần có ít nhất 3 ký tự.", "error");
    element("register-username").focus();
    return;
  }
  if (!validateEmail(email)) {
    setMessage("register-message", "Vui lòng nhập địa chỉ email hợp lệ.", "error");
    element("register-email").focus();
    return;
  }
  if (!validatePhone(phone)) {
    setMessage("register-message", "Số điện thoại chưa đúng định dạng Việt Nam.", "error");
    element("register-phone").focus();
    return;
  }
  if (!dob || getAge(dob) < 13) {
    setMessage("register-message", "Bạn cần đủ 13 tuổi để tạo tài khoản.", "error");
    element("register-dob").focus();
    return;
  }
  if (!PASSWORD_PATTERN.test(password)) {
    setMessage("register-message", "Mật khẩu cần ít nhất 6 ký tự, gồm chữ hoa, chữ thường và số.", "error");
    element("register-password").focus();
    return;
  }
  if (password !== confirmPassword) {
    setMessage("register-message", "Mật khẩu xác nhận chưa khớp.", "error");
    element("register-confirm-password").focus();
    return;
  }
  if (!element("register-terms").checked) {
    setMessage("register-message", "Vui lòng đồng ý với điều khoản để tiếp tục.", "error");
    element("register-terms").focus();
    return;
  }

  setBusy(submitButton, true, "Đang tạo tài khoản...");
  let createdAuthUser = null;
  try {
    if (!(await usernameIsAvailable(username))) {
      setMessage("register-message", "Tên người dùng này đã được sử dụng.", "error");
      return;
    }
    registrationInProgress = true;
    const credential = await createUserWithEmailAndPassword(auth, email, password);
    createdAuthUser = credential.user;
    const timestamp = new Date().toISOString();
    await saveProfileWithUniqueUsername(credential.user, {
      username,
      usernameNormalized: normalizedUsername(username),
      email,
      sdt: phone.replace(/[\s().-]/g, ""),
      dob,
      createdAt: timestamp,
      updatedAt: timestamp,
      last_login: ""
    });
    await signOut(auth);
    registrationInProgress = false;
    clearStoredUser();
    form.reset();
    showPanel("login");
    element("login-email").value = email;
    setMessage("login-message", "Tạo tài khoản thành công. Hãy đăng nhập để bắt đầu!", "success");
  } catch (error) {
    let partialSignupMessage = "";
    if (createdAuthUser && auth.currentUser?.uid === createdAuthUser.uid) {
      try {
        await signOut(auth);
        clearStoredUser();
        partialSignupMessage = "Firebase Auth đã tạo tài khoản nhưng chưa lưu được hồ sơ Firestore. Hãy kiểm tra quyền Firestore rồi thử đăng nhập lại.";
      } catch (signOutError) {
        console.error("Không thể kết thúc phiên đăng ký chưa hoàn tất:", signOutError);
        partialSignupMessage = "Firebase Auth đã tạo tài khoản nhưng chưa lưu được hồ sơ Firestore và chưa thể đăng xuất. Hãy tải lại trang sau khi kiểm tra quyền Firestore.";
      }
    }
    registrationInProgress = false;
    if (partialSignupMessage) {
      setMessage("register-message", partialSignupMessage, "error");
      console.error("Không thể hoàn tất lưu hồ sơ đăng ký:", error);
    } else {
      showFirebaseError("register-message", error, "tạo tài khoản");
    }
  } finally {
    setBusy(submitButton, false);
  }
});

element("login-form").addEventListener("submit", async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const submitButton = form.querySelector('button[type="submit"]');
  const email = element("login-email").value.trim();
  const password = element("login-password").value;
  setMessage("login-message");

  if (!validateEmail(email)) {
    setMessage("login-message", "Vui lòng nhập địa chỉ email hợp lệ.", "error");
    element("login-email").focus();
    return;
  }
  if (!PASSWORD_PATTERN.test(password)) {
    setMessage("login-message", "Mật khẩu cần ít nhất 6 ký tự, gồm chữ hoa, chữ thường và số.", "error");
    element("login-password").focus();
    return;
  }

  setBusy(submitButton, true, "Đang đăng nhập...");
  let authenticatedProfile = null;
  try {
    const credential = await signInWithEmailAndPassword(auth, email, password);
    const profileData = await ensureProfile(credential.user);
    authenticatedProfile = profileFromDocument(credential.user, profileData);
    const lastLogin = new Date().toISOString();
    await setDoc(doc(db, "users", credential.user.uid), {
      last_login: lastLogin,
      updatedAt: lastLogin
    }, { merge: true });
    const user = { ...profileFromDocument(credential.user, profileData, lastLogin), last_login: lastLogin };
    storeCurrentUser(user);
    renderProfile(user);
    showPanel("profile");
    setMessage("profile-status", "Đăng nhập thành công. Chào mừng bạn trở lại!", "success");
  } catch (error) {
    if (auth.currentUser && authenticatedProfile) {
      renderProfile(authenticatedProfile);
      showPanel("profile");
      showFirebaseError("profile-status", error, "hoàn tất cập nhật phiên đăng nhập");
    } else {
      showFirebaseError("login-message", error, "đăng nhập");
    }
  } finally {
    setBusy(submitButton, false);
  }
});

element("google-login").addEventListener("click", async event => {
  const button = event.currentTarget;
  setMessage("login-message");
  setBusy(button, true, "Đang kết nối Google...");
  let authenticatedProfile = null;
  try {
    const credential = await signInWithPopup(auth, googleProvider);
    const profileData = await ensureProfile(credential.user);
    authenticatedProfile = profileFromDocument(credential.user, profileData);
    const lastLogin = new Date().toISOString();
    await setDoc(doc(db, "users", credential.user.uid), {
      last_login: lastLogin,
      updatedAt: lastLogin
    }, { merge: true });
    const user = { ...profileFromDocument(credential.user, profileData, lastLogin), last_login: lastLogin };
    storeCurrentUser(user);
    renderProfile(user);
    showPanel("profile");
    setMessage("profile-status", "Đăng nhập Google thành công. Chào mừng bạn!", "success");
  } catch (error) {
    if (auth.currentUser && authenticatedProfile) {
      renderProfile(authenticatedProfile);
      showPanel("profile");
      showFirebaseError("profile-status", error, "hoàn tất cập nhật phiên đăng nhập Google");
    } else {
      showFirebaseError("login-message", error, "đăng nhập bằng Google");
    }
  } finally {
    setBusy(button, false);
  }
});

function setEditMode(enabled) {
  element("profile-details").hidden = enabled;
  element("profile-edit-form").hidden = !enabled;
  element("edit-profile").hidden = enabled;
  element("save-profile").hidden = !enabled;
  element("cancel-edit").hidden = !enabled;
  setMessage("profile-message");
  if (enabled) element("edit-username").focus();
}

element("edit-profile").addEventListener("click", () => setEditMode(true));
element("cancel-edit").addEventListener("click", () => {
  if (currentProfile) renderProfile(currentProfile);
  setEditMode(false);
});

element("profile-edit-form").addEventListener("submit", async event => {
  event.preventDefault();
  const username = element("edit-username").value.trim();
  const phone = element("edit-phone").value.trim();
  const dob = element("edit-dob").value;
  const user = auth.currentUser;

  setMessage("profile-message");
  if (!user || !currentProfile) {
    setMessage("profile-message", "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.", "error");
    return;
  }
  if (username.length < 3) {
    setMessage("profile-message", "Tên người dùng cần có ít nhất 3 ký tự.", "error");
    element("edit-username").focus();
    return;
  }
  if (!validatePhone(phone)) {
    setMessage("profile-message", "Số điện thoại chưa đúng định dạng Việt Nam.", "error");
    element("edit-phone").focus();
    return;
  }
  if (!dob || getAge(dob) < 13) {
    setMessage("profile-message", "Ngày sinh phải cho biết bạn đã đủ 13 tuổi.", "error");
    element("edit-dob").focus();
    return;
  }

  const saveButton = element("save-profile");
  setBusy(saveButton, true, "Đang lưu...");
  try {
    if (!(await usernameIsAvailable(username, user.uid))) {
      setMessage("profile-message", "Tên người dùng này đã được sử dụng.", "error");
      return;
    }
    const updatedAt = new Date().toISOString();
    const updatedProfile = {
      ...currentProfile,
      username,
      sdt: phone.replace(/[\s().-]/g, ""),
      dob
    };
    await saveProfileWithUniqueUsername(user, {
      username: updatedProfile.username,
      usernameNormalized: normalizedUsername(updatedProfile.username),
      sdt: updatedProfile.sdt,
      dob: updatedProfile.dob,
      updatedAt
    }, currentProfile.username);
    currentProfile = updatedProfile;
    storeCurrentUser(updatedProfile);
    renderProfile(updatedProfile);
    setEditMode(false);
    setMessage("profile-status", "Thông tin tài khoản đã được cập nhật.", "success");
  } catch (error) {
    showFirebaseError("profile-message", error, "lưu thông tin");
  } finally {
    setBusy(saveButton, false);
  }
});

element("logout-button").addEventListener("click", async event => {
  const button = event.currentTarget;
  setBusy(button, true, "Đang đăng xuất...");
  try {
    await signOut(auth);
    clearStoredUser();
    currentProfile = null;
    setMessage("login-message", "Bạn đã đăng xuất khỏi tài khoản.", "success");
    setMessage("profile-status");
    showPanel("login");
  } catch (error) {
    showFirebaseError("profile-status", error, "đăng xuất");
  } finally {
    setBusy(button, false);
  }
});

onAuthStateChanged(auth, async authUser => {
  if (registrationInProgress) return;
  const requestId = ++profileRequestId;
  if (!authUser) {
    clearStoredUser();
    currentProfile = null;
    if (!element("profile-panel").hidden) showPanel("login");
    return;
  }

  try {
    const storedUser = readStoredUser();
    const profileData = await ensureProfile(authUser);
    if (requestId !== profileRequestId || auth.currentUser?.uid !== authUser.uid) return;
    const user = profileFromDocument(
      authUser,
      profileData,
      storedUser?.uid === authUser.uid ? storedUser.last_login : profileData.last_login
    );
    storeCurrentUser(user);
    renderProfile(user);
    showPanel("profile");
  } catch (error) {
    if (requestId !== profileRequestId) return;
    showPanel("profile");
    setMessage("profile-status", "Đã xác thực tài khoản nhưng không thể tải hồ sơ từ Firestore. Hãy thử tải lại trang hoặc kiểm tra quyền Firestore.", "error");
    console.error("Không thể tải hồ sơ tài khoản:", error);
  }
});