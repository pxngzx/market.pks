/* Phukhieo Marketing - Full Social, Reports, Theme Switcher & Admin Email Notifications */

const GOOGLE_SCRIPT_URL = "https://script.google.com/macros/s/AKfycbwosonLZnyj-j2nwp7vqzDz6VOJZiyJtdFPtlFL6cWSqLxJ3KcDLtBPKuZRhd9l0Yy0AQ/exec";
const LOCAL_LIKES_KEY = "pk_local_likes_v1";
const LOCAL_COMMENTS_KEY = "pk_local_comments_v1";
const LOCAL_REPORTS_KEY = "pk_local_reports_v1";
const DELETED_COMMENTS_KEY = "pk_deleted_comments_v1";
const DELETED_PRODUCTS_KEY = "pk_deleted_products_v1";
const DISMISSED_REPORTS_KEY = "pk_dismissed_reports_v1";
const THEME_KEY = "pk_theme_mode";

const placeholder = "assets/images/product-placeholder.svg";
const $ = (selector) => document.querySelector(selector);
const escapeHTML = (value = "") => String(value).replace(/[&<>"']/g, c => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
}[c]));
const money = value => new Intl.NumberFormat("th-TH").format(Number(value) || 0);

let socialCache = { likes: [], comments: [], reports: [] };
let productsCache = [];

function getCurrentUser() {
  try {
    const raw = localStorage.getItem("pk_seller_auth");
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.email) return null;
    return {
      email: String(parsed.email).toLowerCase(),
      name: parsed.name || parsed.email.split("@")[0],
      picture: parsed.picture || ""
    };
  } catch {
    return null;
  }
}

function isAdminLoggedIn() {
  try {
    const raw = localStorage.getItem("pk_admin_auth");
    if (!raw) return false;
    const parsed = JSON.parse(raw);
    return Boolean(parsed?.email);
  } catch {
    return false;
  }
}

function getThemeMode() {
  return localStorage.getItem(THEME_KEY) === "galaxy" ? "galaxy" : "rainbow";
}

function applyThemeMode(mode) {
  const cleanMode = mode === "galaxy" ? "galaxy" : "rainbow";
  localStorage.setItem(THEME_KEY, cleanMode);
  document.documentElement.setAttribute("data-theme", cleanMode);
  document.body?.setAttribute("data-theme", cleanMode);
  const btn = document.getElementById("theme-toggle-btn");
  if (btn) {
    btn.textContent = cleanMode === "galaxy" ? "🌈 สายรุ้ง" : "🌌 กาแล็กซี";
  }
}

function initThemeSwitcher() {
  applyThemeMode(getThemeMode());
  if (document.getElementById("theme-switcher-container")) return;

  const box = document.createElement("div");
  box.id = "theme-switcher-container";
  box.innerHTML = `
    <span>ธีม</span>
    <button id="theme-toggle-btn" type="button">${getThemeMode() === "galaxy" ? "🌈 สายรุ้ง" : "🌌 กาแล็กซี"}</button>
  `;
  document.body.appendChild(box);

  document.getElementById("theme-toggle-btn")?.addEventListener("click", () => {
    const next = getThemeMode() === "galaxy" ? "rainbow" : "galaxy";
    applyThemeMode(next);
  });
}

function readJsonArray(key) {
  try { return JSON.parse(localStorage.getItem(key) || "[]"); } catch { return []; }
}
function writeJsonArray(key, arr) {
  localStorage.setItem(key, JSON.stringify(arr));
}
function getDeletedIds(key) {
  return new Set(readJsonArray(key).map(String));
}
function addDeletedId(key, id) {
  const set = getDeletedIds(key);
  set.add(String(id));
  writeJsonArray(key, Array.from(set));
}

function mergeUniqueLikes(remoteLikes = []) {
  const local = readJsonArray(LOCAL_LIKES_KEY);
  const map = new Map();
  [...remoteLikes, ...local].forEach(item => {
    if (!item?.productId || !item?.userEmail) return;
    const key = `${String(item.productId)}__${String(item.userEmail).toLowerCase()}`;
    map.set(key, { productId: String(item.productId), userEmail: String(item.userEmail).toLowerCase() });
  });
  return Array.from(map.values());
}

function mergeUniqueComments(remoteComments = []) {
  const deleted = getDeletedIds(DELETED_COMMENTS_KEY);
  const local = readJsonArray(LOCAL_COMMENTS_KEY);
  const map = new Map();
  [...remoteComments, ...local].forEach(item => {
    if (!item?.id || !item?.productId) return;
    if (deleted.has(String(item.id))) return;
    map.set(String(item.id), item);
  });
  return Array.from(map.values()).sort((a, b) => Number(a.createdAt || 0) - Number(b.createdAt || 0));
}

function mergeUniqueReports(remoteReports = []) {
  const dismissed = getDeletedIds(DISMISSED_REPORTS_KEY);
  const deletedComments = getDeletedIds(DELETED_COMMENTS_KEY);
  const deletedProducts = getDeletedIds(DELETED_PRODUCTS_KEY);
  const local = readJsonArray(LOCAL_REPORTS_KEY);
  const map = new Map();

  [...remoteReports, ...local].forEach(item => {
    if (!item?.id || !item?.targetId) return;
    if (dismissed.has(String(item.id))) return;
    if (item.targetType === "comment" && deletedComments.has(String(item.targetId))) return;
    if (item.targetType === "product" && deletedProducts.has(String(item.targetId))) return;
    map.set(String(item.id), item);
  });

  return Array.from(map.values()).sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));
}

async function fetchSocialData(forceRefresh = false) {
  if (!forceRefresh && (socialCache.likes.length || socialCache.comments.length || socialCache.reports.length)) {
    return {
      likes: mergeUniqueLikes(socialCache.likes),
      comments: mergeUniqueComments(socialCache.comments),
      reports: mergeUniqueReports(socialCache.reports)
    };
  }
  try {
    const res = await fetch(`${GOOGLE_SCRIPT_URL}?type=social`);
    const data = await res.json();
    if (data) {
      socialCache = {
        likes: Array.isArray(data.likes) ? data.likes : [],
        comments: Array.isArray(data.comments) ? data.comments : [],
        reports: Array.isArray(data.reports) ? data.reports : []
      };
    }
  } catch (e) {
    console.warn("Fallback to local social storage:", e);
  }
  return {
    likes: mergeUniqueLikes(socialCache.likes),
    comments: mergeUniqueComments(socialCache.comments),
    reports: mergeUniqueReports(socialCache.reports)
  };
}

function getProductLikeInfo(productId, likesList = socialCache.likes) {
  const pid = String(productId);
  const user = getCurrentUser();
  const productLikes = likesList.filter(l => String(l.productId) === pid);
  const likedByMe = user ? productLikes.some(l => String(l.userEmail).toLowerCase() === user.email) : false;
  return { count: productLikes.length, liked: likedByMe };
}

async function toggleProductLike(productId) {
  const user = getCurrentUser();
  if (!user) {
    alert("กรุณาเข้าสู่ระบบด้วยอีเมล @phukhieo.ac.th ก่อนกดถูกใจครับ");
    return;
  }
  const pid = String(productId);
  const currentLikes = mergeUniqueLikes(socialCache.likes);
  const existsIdx = currentLikes.findIndex(
    l => String(l.productId) === pid && String(l.userEmail).toLowerCase() === user.email
  );

  if (existsIdx >= 0) {
    currentLikes.splice(existsIdx, 1);
  } else {
    currentLikes.push({ productId: pid, userEmail: user.email });
  }

  socialCache.likes = currentLikes;
  writeJsonArray(LOCAL_LIKES_KEY, currentLikes);
  refreshAllLikeButtons();

  try {
    await fetch(GOOGLE_SCRIPT_URL, {
      method: "POST",
      mode: "no-cors",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({
        action: "toggle_like",
        productId: pid,
        userEmail: user.email
      })
    });
  } catch (e) {
    console.warn("Sync like failed:", e);
  }
}

function refreshAllLikeButtons() {
  const likes = mergeUniqueLikes(socialCache.likes);
  document.querySelectorAll("[data-like-btn]").forEach(btn => {
    const pid = btn.dataset.likeBtn;
    const info = getProductLikeInfo(pid, likes);
    btn.classList.toggle("liked", info.liked);
    const iconEl = btn.querySelector(".like-icon");
    const countEl = btn.querySelector(".like-count");
    if (iconEl) iconEl.textContent = info.liked ? "♥" : "♡";
    if (countEl) countEl.textContent = info.count;
  });
}

function bindLikeEvents(root = document) {
  root.querySelectorAll("[data-like-btn]").forEach(btn => {
    if (btn.dataset.boundLike) return;
    btn.dataset.boundLike = "1";
    btn.addEventListener("click", async (e) => {
      e.preventDefault();
      e.stopPropagation();
      await toggleProductLike(btn.dataset.likeBtn);
    });
  });
}

function renderLikeButtonHTML(productId, showLabel = false) {
  const info = getProductLikeInfo(productId, mergeUniqueLikes(socialCache.likes));
  return `<button type="button" class="like-btn ${info.liked ? "liked" : ""}" data-like-btn="${escapeHTML(productId)}" aria-label="ถูกใจสินค้า">
    <span class="like-icon">${info.liked ? "♥" : "♡"}</span>
    <span class="like-count">${info.count}</span>
    ${showLabel ? `<span class="like-label">${info.liked ? "ถูกใจแล้ว" : "ถูกใจ"}</span>` : ""}
  </button>`;
}

async function submitReport({ targetType, targetId, targetLabel, targetOwnerEmail }) {
  const user = getCurrentUser();
  if (!user) {
    alert("กรุณาเข้าสู่ระบบก่อนรายงานครับ");
    return;
  }
  const reason = prompt(
    targetType === "product"
      ? `ระบุสาเหตุที่รายงานสินค้า "${targetLabel}" (เช่น ราคาไม่เหมาะสม, รูปไม่ตรงปก, สแปม):`
      : `ระบุสาเหตุที่รายงานความคิดเห็นนี้ (เช่น คำไม่สุภาพ, สแปม, ชักชวนผิดกฎ):`
  );
  if (!reason || !reason.trim()) return;

  const reportObj = {
    id: "rep_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
    targetType,
    targetId: String(targetId),
    targetLabel: String(targetLabel || ""),
    targetOwnerEmail: String(targetOwnerEmail || ""),
    reason: reason.trim(),
    reporterName: user.name,
    reporterEmail: user.email,
    createdAt: Date.now()
  };

  const merged = mergeUniqueReports(socialCache.reports);
  merged.unshift(reportObj);
  socialCache.reports = merged;
  writeJsonArray(LOCAL_REPORTS_KEY, merged);

  try {
    await fetch(GOOGLE_SCRIPT_URL, {
      method: "POST",
      mode: "no-cors",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ action: "add_report", ...reportObj })
    });
  } catch (e) {
    console.warn("Send report failed:", e);
  }

  alert("ส่งรายงานไปยังผู้ดูแลระบบเรียบร้อยแล้วครับ/ค่ะ");
}

function isProductOwner(product, user) {
  if (!product || !user) return false;
  const email = user.email.toLowerCase();
  if (product.sellerEmail && String(product.sellerEmail).toLowerCase() === email) return true;
  if (product.contact && String(product.contact).toLowerCase().includes(email)) return true;
  return false;
}

function productCard(product, owner = false) {
  const pid = product.id || "";
  const statusText = product.status === "approved"
    ? "อนุมัติแล้ว"
    : product.status === "rejected"
    ? "ไม่อนุมัติ"
    : "รอตรวจสอบ";

  return `<article class="product-card" data-card-id="${escapeHTML(pid)}">
    <a href="product.html?id=${encodeURIComponent(pid)}"><img class="product-image" src="${product.image || placeholder}" alt="${escapeHTML(product.name)}" onerror="this.src='${placeholder}'"></a>
    <div class="product-card-body">
      <div class="product-card-top">
        <h3><a href="product.html?id=${encodeURIComponent(pid)}">${escapeHTML(product.name)}</a></h3>
        ${renderLikeButtonHTML(pid, false)}
      </div>
      <div class="product-price">฿${money(product.price)}</div>
      <div class="product-meta">
        <span>${escapeHTML(product.contact || "โรงเรียนภูเขียว")}</span>
        <span class="status-pill">${statusText}</span>
      </div>
    </div>
    ${owner ? `<div class="admin-card-actions"><button type="button" class="btn btn-danger" data-delete-id="${escapeHTML(pid)}">ลบสินค้า</button></div>` : ""}
  </article>`;
}

async function fetchProductsFromGoogle() {
  try {
    const response = await fetch(GOOGLE_SCRIPT_URL);
    const data = await response.json();
    const deleted = getDeletedIds(DELETED_PRODUCTS_KEY);
    const list = Array.isArray(data) ? data.filter(p => !deleted.has(String(p.id))) : [];
    productsCache = list;
    return list;
  } catch (e) {
    console.error("Error loading products: ", e);
    return [];
  }
}

async function deleteProductById(productId, options = {}) {
  const pid = String(productId);
  addDeletedId(DELETED_PRODUCTS_KEY, pid);
  const payload = {
    action: "delete",
    id: pid,
    userEmail: options.userEmail || null,
    targetEmail: options.targetEmail || null,
    productName: options.productName || "",
    sendNotification: Boolean(options.sendNotification),
    reason: options.reason || ""
  };

  await fetch(GOOGLE_SCRIPT_URL, {
    method: "POST",
    mode: "no-cors",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify(payload)
  });
}

async function setupHome() {
  const target = $("#featured-products");
  if (!target) return;

  const [products, social] = await Promise.all([
    fetchProductsFromGoogle(),
    fetchSocialData()
  ]);
  socialCache = social;

  const likesList = mergeUniqueLikes(social.likes);

  const rankedApproved = products
    .filter(p => p.status === "approved")
    .map(p => {
      const likeCount = likesList.filter(l => String(l.productId) === String(p.id)).length;
      return { ...p, _likeCount: likeCount };
    })
    .sort((a, b) => {
      if (b._likeCount !== a._likeCount) return b._likeCount - a._likeCount;
      return Number(b.createdAt || 0) - Number(a.createdAt || 0);
    })
    .slice(0, 3);

  target.innerHTML = rankedApproved.length
    ? rankedApproved.map((p, idx) => {
      const cardHtml = productCard(p);
      const badgeText = p._likeCount > 0
        ? `🔥 ยอดฮิต #${idx + 1} · ♥ ${p._likeCount}`
        : `✨ แนะนำสำหรับคุณ`;
      return cardHtml.replace(
        '<div class="product-card-body">',
        `<div class="product-card-body"><div class="trending-tag">${escapeHTML(badgeText)}</div>`
      );
    }).join("")
    : `<div class="empty-state">ยังไม่มีสินค้าแนะนำในขณะนี้</div>`;

  bindLikeEvents(target);
  refreshAllLikeButtons();
}

async function setupSearch() {
  const target = $("#all-products");
  if (!target) return;
  const input = $("#search-input"), sort = $("#sort-select"), count = $("#results-count");

  const [allData] = await Promise.all([fetchProductsFromGoogle(), fetchSocialData()]);
  const render = () => {
    let products = allData.filter(p => p.status === "approved");
    const q = (input?.value || "").trim().toLowerCase();
    if (q) products = products.filter(p => `${p.name} ${p.description} ${p.contact}`.toLowerCase().includes(q));
    if (sort?.value === "price-low") products.sort((a, b) => Number(a.price) - Number(b.price));
    else if (sort?.value === "price-high") products.sort((a, b) => Number(b.price) - Number(a.price));
    else products.sort((a, b) => Number(b.createdAt) - Number(a.createdAt));
    if (count) count.textContent = `พบ ${products.length} รายการ`;
    target.innerHTML = products.length
      ? products.map(p => productCard(p)).join("")
      : `<div class="empty-state">ไม่พบสินค้า</div>`;
    bindLikeEvents(target);
    refreshAllLikeButtons();
  };
  input?.addEventListener("input", render);
  sort?.addEventListener("change", render);
  render();
}

function formatCommentTime(ts) {
  if (!ts) return "";
  const d = new Date(Number(ts));
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("th-TH", { dateStyle: "short", timeStyle: "short" });
}

async function setupDetail() {
  const target = $("#product-detail");
  if (!target) return;
  const id = new URLSearchParams(location.search).get("id");
  const [products, social] = await Promise.all([fetchProductsFromGoogle(), fetchSocialData()]);
  socialCache = social;

  const user = getCurrentUser();
  const adminActive = isAdminLoggedIn();
  const product = products.find(p => String(p.id) === String(id) && p.status === "approved");
  if (!product) {
    target.innerHTML = `<div class="empty-state">ไม่พบสินค้านี้ หรือสินค้ายังไม่ได้รับการอนุมัติ</div>`;
    return;
  }

  const canDeleteProduct = isProductOwner(product, user);

  target.innerHTML = `
    <img class="detail-image" src="${product.image || placeholder}" alt="${escapeHTML(product.name)}" onerror="this.src='${placeholder}'">
    <div class="detail-info">
      <span class="eyebrow">PHUKHIEO MARKETPLACE</span>
      <h1>${escapeHTML(product.name)}</h1>
      <div class="detail-actions-row">
        <div class="detail-price">฿${money(product.price)}</div>
        ${renderLikeButtonHTML(product.id, true)}
        <button type="button" id="report-product-btn" class="report-btn">⚑ รายงานสินค้า</button>
        ${canDeleteProduct ? `<button type="button" id="owner-delete-detail-btn" class="btn btn-danger">ลบสินค้าของฉัน</button>` : ""}
      </div>
      <p class="detail-description">${escapeHTML(product.description || "ไม่มีรายละเอียดเพิ่มเติม")}</p>
      <div class="detail-contact">
        <b>ช่องทางติดต่อผู้ขาย</b>
        <p>${escapeHTML(product.contact)}</p>
        <small>โปรดนัดรับและซื้อขายในพื้นที่ปลอดภัย</small>
      </div>
    </div>
  `;
  bindLikeEvents(target);
  refreshAllLikeButtons();

  $("#report-product-btn")?.addEventListener("click", async () => {
    await submitReport({
      targetType: "product",
      targetId: product.id,
      targetLabel: product.name,
      targetOwnerEmail: product.sellerEmail || ""
    });
  });

  $("#owner-delete-detail-btn")?.addEventListener("click", async () => {
    if (!confirm("ต้องการลบสินค้านี้ของคุณออกจากระบบใช่ไหมครับ?")) return;
    await deleteProductById(product.id, { userEmail: user.email });
    alert("ลบสินค้าเรียบร้อยแล้วครับ");
    window.location.replace("search.html");
  });

  const commentsBox = $("#comments-section");
  if (!commentsBox) return;

  const renderComments = () => {
    const currentUser = getCurrentUser();
    const list = mergeUniqueComments(socialCache.comments).filter(c => String(c.productId) === String(product.id));
    const listEl = $("#comment-list");
    const countEl = $("#comment-count");
    if (countEl) countEl.textContent = `${list.length} ความคิดเห็น`;
    if (listEl) {
      listEl.innerHTML = list.length
        ? list.map(c => {
          const isMyComment = currentUser && String(c.userEmail || "").toLowerCase() === currentUser.email;
          const canDeleteComment = isMyComment || adminActive;
          return `
            <div class="comment-item" data-comment-id="${escapeHTML(c.id)}">
              <div class="comment-head">
                <div>
                  <b>${escapeHTML(c.userName || "ผู้ใช้โรงเรียนภูเขียว")}</b>
                  <span class="comment-time">${escapeHTML(formatCommentTime(c.createdAt))}</span>
                </div>
                <div class="comment-actions-inline">
                  <button type="button" class="comment-report-btn" data-report-comment="${escapeHTML(c.id)}">รายงาน</button>
                  ${canDeleteComment ? `<button type="button" class="comment-delete-btn" data-delete-comment="${escapeHTML(c.id)}">ลบ</button>` : ""}
                </div>
              </div>
              <p class="comment-body">${escapeHTML(c.content)}</p>
            </div>
          `;
        }).join("")
        : `<div class="empty-comment">ยังไม่มีความคิดเห็น มาเริ่มคอมเมนต์เป็นคนแรกกันเลย!</div>`;

      listEl.querySelectorAll("[data-report-comment]").forEach(btn => {
        btn.addEventListener("click", async () => {
          const commentId = btn.dataset.reportComment;
          const targetComment = list.find(item => String(item.id) === String(commentId));
          await submitReport({
            targetType: "comment",
            targetId: commentId,
            targetLabel: targetComment?.content || "",
            targetOwnerEmail: targetComment?.userEmail || ""
          });
        });
      });

      listEl.querySelectorAll("[data-delete-comment]").forEach(btn => {
        btn.addEventListener("click", async () => {
          const commentId = btn.dataset.deleteComment;
          const targetComment = list.find(item => String(item.id) === String(commentId));
          const isOwn = currentUser && String(targetComment?.userEmail || "").toLowerCase() === currentUser.email;

          let reason = "";
          let sendNotification = false;
          if (!isOwn && adminActive) {
            reason = prompt("ระบุสาเหตุที่จะส่งแจ้งเตือนไปยังอีเมลผู้คอมเมนต์:") || "ไม่เป็นไปตามกฎระเบียบของชุมชน";
            sendNotification = true;
          } else {
            if (!confirm("ต้องการลบความคิดเห็นนี้ใช่ไหมครับ?")) return;
          }

          addDeletedId(DELETED_COMMENTS_KEY, commentId);
          const remaining = mergeUniqueComments(socialCache.comments).filter(c => String(c.id) !== String(commentId));
          socialCache.comments = remaining;
          writeJsonArray(LOCAL_COMMENTS_KEY, remaining);
          renderComments();

          try {
            await fetch(GOOGLE_SCRIPT_URL, {
              method: "POST",
              mode: "no-cors",
              headers: { "Content-Type": "text/plain;charset=utf-8" },
              body: JSON.stringify({
                action: "delete_comment",
                id: commentId,
                userEmail: currentUser?.email || null,
                isAdmin: adminActive,
                targetEmail: targetComment?.userEmail || "",
                content: targetComment?.content || "",
                sendNotification,
                reason
              })
            });
          } catch (err) {
            console.warn("Delete comment failed:", err);
          }
        });
      });
    }
  };

  renderComments();

  const form = $("#comment-form");
  form?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const activeUser = getCurrentUser();
    if (!activeUser) {
      alert("กรุณาเข้าสู่ระบบก่อนแสดงความคิดเห็นครับ");
      return;
    }
    const textarea = $("#comment-input");
    const submitBtn = $("#comment-submit");
    const content = (textarea?.value || "").trim();
    if (!content) return;

    const newComment = {
      id: "cmt_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
      productId: String(product.id),
      userName: activeUser.name,
      userEmail: activeUser.email,
      content,
      createdAt: Date.now()
    };

    const updated = [...mergeUniqueComments(socialCache.comments), newComment];
    socialCache.comments = updated;
    writeJsonArray(LOCAL_COMMENTS_KEY, updated);
    if (textarea) textarea.value = "";
    renderComments();

    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = "กำลังส่ง...";
    }
    try {
      await fetch(GOOGLE_SCRIPT_URL, {
        method: "POST",
        mode: "no-cors",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({ action: "add_comment", ...newComment })
      });
    } catch (err) {
      console.warn("Send comment failed:", err);
    } finally {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = "ส่งความคิดเห็น";
      }
    }
  });
}

async function setupSeller() {
  const form = $("#product-form");
  const myListTarget = $("#my-products-list");
  if (!form && !myListTarget) return;

  const user = getCurrentUser();

  const renderMyListings = async () => {
    if (!myListTarget) return;
    if (!user) {
      myListTarget.innerHTML = `<div class="empty-state">กรุณาเข้าสู่ระบบเพื่อดูรายการสินค้าของคุณ</div>`;
      return;
    }
    myListTarget.innerHTML = `<div class="empty-state">กำลังโหลดรายการสินค้าของคุณ...</div>`;
    const [products] = await Promise.all([fetchProductsFromGoogle(), fetchSocialData()]);
    const mine = products
      .filter(p => isProductOwner(p, user))
      .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));

    myListTarget.innerHTML = mine.length
      ? mine.map(p => productCard(p, true)).join("")
      : `<div class="empty-state">คุณยังไม่มีรายการสินค้าที่ลงขาย</div>`;

    bindLikeEvents(myListTarget);
    refreshAllLikeButtons();

    myListTarget.querySelectorAll("[data-delete-id]").forEach(btn => {
      btn.addEventListener("click", async () => {
        const pid = btn.dataset.deleteId;
        if (!confirm("ต้องการลบสินค้านี้ของคุณออกจากระบบใช่ไหมครับ?")) return;
        btn.disabled = true;
        btn.textContent = "กำลังลบ...";
        await deleteProductById(pid, { userEmail: user.email });
        alert("ลบสินค้าเรียบร้อยแล้วครับ");
        await renderMyListings();
      });
    });
  };

  if (myListTarget) {
    renderMyListings();
  }

  if (!form) return;
  const imageInput = $("#product-image"), preview = $("#image-preview");
  let selectedImageBase64 = "";

  imageInput?.addEventListener("change", () => {
    const file = imageInput.files?.[0];
    if (!file) return;

    if (file.size > 2 * 1024 * 1024) {
      alert("รูปภาพมีขนาดใหญ่เกิน 2 MB ครับ กรุณาเลือกรูปภาพที่มีขนาดเล็กกว่านี้");
      imageInput.value = "";
      selectedImageBase64 = "";
      if (preview) preview.innerHTML = "<span>ภาพตัวอย่างจะแสดงที่นี่</span>";
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      selectedImageBase64 = reader.result;
      if (preview) preview.innerHTML = `<img src="${selectedImageBase64}">`;
    };
    reader.readAsDataURL(file);
  });

  form.addEventListener("submit", async event => {
    event.preventDefault();
    const btn = $("#submit-product");

    if (!selectedImageBase64) {
      alert("กรุณาเลือกรูปภาพสินค้าก่อนส่งข้อมูลครับ");
      return;
    }

    const activeUser = getCurrentUser() || { email: "38340@phukhieo.ac.th", name: "ผู้ใช้งานระบบ" };

    if (btn) {
      btn.disabled = true;
      btn.textContent = "กำลังบันทึกข้อมูล...";
    }

    try {
      const payload = {
        action: "create",
        id: "prod_" + Date.now(),
        name: $("#product-name").value.trim(),
        price: Number($("#product-price").value),
        description: $("#product-description").value.trim(),
        contact: $("#product-contact").value.trim(),
        image: selectedImageBase64,
        status: "pending",
        createdAt: Date.now(),
        sellerEmail: activeUser.email,
        sellerName: activeUser.name
      };

      await fetch(GOOGLE_SCRIPT_URL, {
        method: "POST",
        mode: "no-cors",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify(payload)
      });

      alert("ส่งสินค้าให้ Admin ตรวจสอบเรียบร้อยแล้วค่ะ! 🌸");
      form.reset();
      selectedImageBase64 = "";
      if (preview) preview.innerHTML = "<span>ภาพตัวอย่างจะแสดงที่นี่</span>";
      setTimeout(renderMyListings, 1500);
    } catch (e) {
      alert("เกิดข้อผิดพลาดในการบันทึกข้อมูล: " + e.message);
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = "ส่งให้ Admin อนุมัติ ↗";
      }
    }
  });
}

async function setupAccountWishlist() {
  const target = $("#liked-products-list");
  if (!target) return;
  const user = getCurrentUser();
  const [products, social] = await Promise.all([fetchProductsFromGoogle(), fetchSocialData()]);
  socialCache = social;

  if (!user) {
    target.innerHTML = `<div class="empty-state">กรุณาเข้าสู่ระบบเพื่อดูรายการสินค้าที่ถูกใจ</div>`;
    return;
  }

  const myLikedIds = new Set(
    mergeUniqueLikes(social.likes)
      .filter(l => String(l.userEmail).toLowerCase() === user.email)
      .map(l => String(l.productId))
  );

  const likedProducts = products.filter(p => p.status === "approved" && myLikedIds.has(String(p.id)));
  target.innerHTML = likedProducts.length
    ? likedProducts.map(p => productCard(p)).join("")
    : `<div class="empty-state">คุณยังไม่ได้กดถูกใจสินค้าใดเลย กด ♡ ที่สินค้าที่ชอบได้เลย!</div>`;

  bindLikeEvents(target);
  refreshAllLikeButtons();
}

function setupAdmin() {
  const dashboard = $("#admin-dashboard");
  if (!dashboard) return;

  const renderAdmin = async () => {
    const [products, social] = await Promise.all([
      fetchProductsFromGoogle(),
      fetchSocialData(true)
    ]);
    socialCache = social;

    const pending = products.filter(p => p.status === "pending");
    const approved = products.filter(p => p.status === "approved");
    const reports = mergeUniqueReports(social.reports);

    const pendingTarget = $("#pending-products");
    const approvedTarget = $("#approved-products");
    const reportsTarget = $("#reported-items-list");

    if (pendingTarget) {
      pendingTarget.innerHTML = pending.length ? pending.map(p => {
        return `<article class="product-card">
          <img class="product-image" src="${p.image || placeholder}" alt="${escapeHTML(p.name)}" onerror="this.src='${placeholder}'">
          <div class="product-card-body">
            <h3>${escapeHTML(p.name)}</h3>
            <div class="product-price">฿${money(p.price)}</div>
            <div class="seller-info-tag">👤 ผู้ลงขาย: ${escapeHTML(p.sellerName || "ไม่ระบุ")} <br>📧 ${escapeHTML(p.sellerEmail || "ไม่ระบุอีเมล")}</div>
            <div class="product-meta"><span>${escapeHTML(p.contact || "โรงเรียนภูเขียว")}</span><span class="status-pill">รอตรวจสอบ</span></div>
          </div>
          <div class="admin-card-actions">
            <button type="button" class="btn btn-success" data-approve="${escapeHTML(p.id)}" data-email="${escapeHTML(p.sellerEmail || "")}" data-name="${escapeHTML(p.name || "")}">อนุมัติ + แจ้งเมล</button>
            <button type="button" class="btn btn-danger" data-reject="${escapeHTML(p.id)}" data-email="${escapeHTML(p.sellerEmail || "")}" data-name="${escapeHTML(p.name || "")}">ปฏิเสธ + แจ้งเมล</button>
          </div>
        </article>`;
      }).join("") : `<div class="empty-state">ไม่มีสินค้ารออนุมัติ</div>`;

      pendingTarget.querySelectorAll("[data-approve]").forEach(b => b.addEventListener("click", async () => {
        const reason = prompt("หมายเหตุเพิ่มเติมที่จะส่งทางอีเมลถึงผู้ขาย (กดตกลงได้เลย):", "สินค้าผ่านการตรวจสอบเรียบร้อยแล้ว") || "สินค้าผ่านการตรวจสอบเรียบร้อยแล้ว";
        await fetch(GOOGLE_SCRIPT_URL, {
          method: "POST",
          mode: "no-cors",
          headers: { "Content-Type": "text/plain;charset=utf-8" },
          body: JSON.stringify({
            action: "update",
            id: b.dataset.approve,
            status: "approved",
            sellerEmail: b.dataset.email,
            productName: b.dataset.name,
            reason
          })
        });
        alert("อนุมัติและส่งอีเมลแจ้งเตือนผู้ขายแล้วครับ/ค่ะ");
        setTimeout(renderAdmin, 1500);
      }));

      pendingTarget.querySelectorAll("[data-reject]").forEach(b => b.addEventListener("click", async () => {
        const reason = prompt("กรุณาระบุสาเหตุที่ปฏิเสธสินค้า เพื่อส่งแจ้งเตือนทางอีเมลผู้ขาย:");
        if (reason === null) return;
        const cleanReason = reason.trim() || "ข้อมูลหรือรูปภาพยังไม่เป็นไปตามเงื่อนไขของระบบ";
        await fetch(GOOGLE_SCRIPT_URL, {
          method: "POST",
          mode: "no-cors",
          headers: { "Content-Type": "text/plain;charset=utf-8" },
          body: JSON.stringify({
            action: "update",
            id: b.dataset.reject,
            status: "rejected",
            sellerEmail: b.dataset.email,
            productName: b.dataset.name,
            reason: cleanReason
          })
        });
        alert("ปฏิเสธคำขอและส่งสาเหตุทางอีเมลให้ผู้ขายแล้วครับ/ค่ะ");
        setTimeout(renderAdmin, 1500);
      }));
    }

    if (approvedTarget) {
      approvedTarget.innerHTML = approved.length ? approved.map(p => productCard(p, true)).join("") : `<div class="empty-state">ยังไม่มีสินค้าที่อนุมัติ</div>`;
      approvedTarget.querySelectorAll("[data-delete-id]").forEach(btn => {
        btn.addEventListener("click", async () => {
          const pid = btn.dataset.deleteId;
          const prodObj = products.find(item => String(item.id) === String(pid));
          const reason = prompt("ระบุสาเหตุที่ลบโพสต์สินค้านี้ (เว้นว่างหากไม่ต้องการส่งเมลแจ้งเตือน):") || "";
          const sendNotification = Boolean(reason.trim());
          if (!sendNotification && !confirm("ต้องการลบสินค้านี้ออกจากระบบใช่ไหมคะ?")) return;

          await deleteProductById(pid, {
            targetEmail: prodObj?.sellerEmail || "",
            productName: prodObj?.name || "",
            sendNotification,
            reason: reason.trim()
          });
          alert(sendNotification ? "ลบสินค้าและส่งอีเมลแจ้งเตือนแล้วครับ/ค่ะ" : "ลบสินค้าเรียบร้อยแล้วค่ะ!");
          setTimeout(renderAdmin, 1500);
        });
      });
    }

    if (reportsTarget) {
      reportsTarget.innerHTML = reports.length ? reports.map(r => {
        const typeLabel = r.targetType === "comment" ? "💬 คอมเมนต์" : "🛍️ โพสต์สินค้า";
        return `
          <div class="report-card" data-report-id="${escapeHTML(r.id)}">
            <div class="report-card-head">
              <span class="report-type-pill">${typeLabel}</span>
              <small>${escapeHTML(formatCommentTime(r.createdAt))}</small>
            </div>
            <div class="report-target-text"><b>เนื้อหา:</b> ${escapeHTML(r.targetLabel || r.targetId)}</div>
            <div class="report-reason-text"><b>สาเหตุที่รายงาน:</b> ${escapeHTML(r.reason)}</div>
            <div class="report-meta-text">ผู้รายงาน: ${escapeHTML(r.reporterName || "-")} (${escapeHTML(r.reporterEmail || "-")}) · เจ้าของเนื้อหา: ${escapeHTML(r.targetOwnerEmail || "ไม่ระบุอีเมล")}</div>
            <div class="report-actions">
              <button type="button" class="btn btn-danger" data-delete-reported="${escapeHTML(r.id)}" data-type="${escapeHTML(r.targetType)}" data-target-id="${escapeHTML(r.targetId)}" data-owner-email="${escapeHTML(r.targetOwnerEmail || "")}" data-label="${escapeHTML(r.targetLabel || "")}">ลบ + แจ้งเมลสาเหตุ</button>
              <button type="button" class="btn btn-outline" data-dismiss-report="${escapeHTML(r.id)}">ยกเลิกรายงาน</button>
            </div>
          </div>
        `;
      }).join("") : `<div class="empty-state">ไม่มีรายการที่ถูกรายงาน</div>`;

      reportsTarget.querySelectorAll("[data-delete-reported]").forEach(btn => {
        btn.addEventListener("click", async () => {
          const repId = btn.dataset.deleteReported;
          const tType = btn.dataset.type;
          const tId = btn.dataset.targetId;
          const ownerEmail = btn.dataset.ownerEmail;
          const label = btn.dataset.label;

          const reason = prompt("ระบุสาเหตุที่จะส่งแจ้งเตือนไปยังอีเมลเจ้าของโพสต์/คอมเมนต์:", "ไม่เป็นไปตามกฎระเบียบของชุมชนโรงเรียนภูเขียว");
          if (reason === null) return;
          const cleanReason = reason.trim() || "ไม่เป็นไปตามกฎระเบียบของชุมชนโรงเรียนภูเขียว";

          if (tType === "comment") {
            addDeletedId(DELETED_COMMENTS_KEY, tId);
            const remainingComments = mergeUniqueComments(socialCache.comments).filter(c => String(c.id) !== String(tId));
            socialCache.comments = remainingComments;
            writeJsonArray(LOCAL_COMMENTS_KEY, remainingComments);

            await fetch(GOOGLE_SCRIPT_URL, {
              method: "POST",
              mode: "no-cors",
              headers: { "Content-Type": "text/plain;charset=utf-8" },
              body: JSON.stringify({
                action: "delete_comment",
                id: tId,
                isAdmin: true,
                targetEmail: ownerEmail,
                content: label,
                sendNotification: true,
                reason: cleanReason
              })
            });
          } else {
            await deleteProductById(tId, {
              targetEmail: ownerEmail,
              productName: label,
              sendNotification: true,
              reason: cleanReason
            });
          }

          addDeletedId(DISMISSED_REPORTS_KEY, repId);
          alert("ลบรายการและส่งอีเมลแจ้งเตือนพร้อมสาเหตุเรียบร้อยแล้วครับ/ค่ะ");
          setTimeout(renderAdmin, 1500);
        });
      });

      reportsTarget.querySelectorAll("[data-dismiss-report]").forEach(btn => {
        btn.addEventListener("click", async () => {
          const repId = btn.dataset.dismissReport;
          addDeletedId(DISMISSED_REPORTS_KEY, repId);
          const remaining = mergeUniqueReports(socialCache.reports).filter(item => String(item.id) !== String(repId));
          socialCache.reports = remaining;
          writeJsonArray(LOCAL_REPORTS_KEY, remaining);

          await fetch(GOOGLE_SCRIPT_URL, {
            method: "POST",
            mode: "no-cors",
            headers: { "Content-Type": "text/plain;charset=utf-8" },
            body: JSON.stringify({ action: "dismiss_report", reportId: repId })
          });
          renderAdmin();
        });
      });
    }
  };

  window.addEventListener("pk-admin-ready", renderAdmin);
  if (localStorage.getItem("pk_admin_auth")) {
    renderAdmin();
  }
}

document.addEventListener('DOMContentLoaded', () => {
  initThemeSwitcher();
  setupHome();
  setupSearch();
  setupDetail();
  setupSeller();
  setupAccountWishlist();
  setupAdmin();

  const whimsicalEmojis = ['🍡', '✨', '💗', '🍰', '🍭'];
  let emojiInterval = null;
  let isEmojiActive = localStorage.getItem("pk_emojis_enabled") !== "false";

  const toggleContainer = document.createElement("div");
  toggleContainer.id = "emoji-toggle-container";
  toggleContainer.innerHTML = `
    <span>✨ เอฟเฟกต์</span>
    <button id="emoji-toggle-btn" type="button">${isEmojiActive ? "ปิดเอฟเฟกต์" : "เปิดเอฟเฟกต์"}</button>
  `;
  document.body.appendChild(toggleContainer);

  const toggleBtn = document.getElementById("emoji-toggle-btn");

  function startEmojis() {
    if (emojiInterval) return;
    emojiInterval = setInterval(() => {
      const el = document.createElement('div');
      el.classList.add('whimsical-petal');
      el.innerText = whimsicalEmojis[Math.floor(Math.random() * whimsicalEmojis.length)];
      el.style.left = Math.random() * 100 + 'vw';
      el.style.animationDuration = (Math.random() * 3 + 4) + 's';
      el.style.fontSize = (Math.random() * 12 + 18) + 'px';
      document.body.appendChild(el);
      setTimeout(() => el.remove(), 7000);
    }, 500);
  }

  function stopEmojis() {
    clearInterval(emojiInterval);
    emojiInterval = null;
    document.querySelectorAll('.whimsical-petal').forEach(el => el.remove());
  }

  if (isEmojiActive) {
    startEmojis();
  }

  toggleBtn.addEventListener("click", () => {
    isEmojiActive = !isEmojiActive;
    localStorage.setItem("pk_emojis_enabled", isEmojiActive);
    if (isEmojiActive) {
      startEmojis();
      toggleBtn.textContent = "ปิดเอฟเฟกต์";
    } else {
      stopEmojis();
      toggleBtn.textContent = "เปิดเอฟเฟกต์";
    }
  });

  const mainContainers = document.querySelectorAll('.hero, .container, header, .card');
  mainContainers.forEach(container => {
    container.style.position = 'relative';
    for (let i = 0; i < 3; i++) {
      const star = document.createElement('span');
      star.classList.add('star-sparkle');
      star.innerText = '✦';
      star.style.top = Math.random() * 80 + 10 + '%';
      star.style.left = Math.random() * 90 + 5 + '%';
      star.style.animationDelay = Math.random() * 2 + 's';
      container.appendChild(star);
    }
  });
});