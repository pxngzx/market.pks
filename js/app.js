/* Phukhieo Marketing - Google Cloud / Sheets Edition + Account, Like, Comment, Owner Delete & Trending Recommend */

const GOOGLE_SCRIPT_URL = "https://script.google.com/macros/s/AKfycbwosonLZnyj-j2nwp7vqzDz6VOJZiyJtdFPtlFL6cWSqLxJ3KcDLtBPKuZRhd9l0Yy0AQ/exec";
const LOCAL_LIKES_KEY = "pk_local_likes_v1";
const LOCAL_COMMENTS_KEY = "pk_local_comments_v1";
const DELETED_COMMENTS_KEY = "pk_deleted_comments_v1";
const DELETED_PRODUCTS_KEY = "pk_deleted_products_v1";

const placeholder = "assets/images/product-placeholder.svg";
const $ = (selector) => document.querySelector(selector);
const escapeHTML = (value = "") => String(value).replace(/[&<>"']/g, c => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
}[c]));
const money = value => new Intl.NumberFormat("th-TH").format(Number(value) || 0);

let socialCache = { likes: [], comments: [] };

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

function getLocalLikes() {
  try { return JSON.parse(localStorage.getItem(LOCAL_LIKES_KEY) || "[]"); } catch { return []; }
}
function saveLocalLikes(arr) {
  localStorage.setItem(LOCAL_LIKES_KEY, JSON.stringify(arr));
}
function getLocalComments() {
  try { return JSON.parse(localStorage.getItem(LOCAL_COMMENTS_KEY) || "[]"); } catch { return []; }
}
function saveLocalComments(arr) {
  localStorage.setItem(LOCAL_COMMENTS_KEY, JSON.stringify(arr));
}
function getDeletedIds(key) {
  try { return new Set(JSON.parse(localStorage.getItem(key) || "[]").map(String)); } catch { return new Set(); }
}
function addDeletedId(key, id) {
  const set = getDeletedIds(key);
  set.add(String(id));
  localStorage.setItem(key, JSON.stringify(Array.from(set)));
}

function mergeUniqueLikes(remoteLikes = []) {
  const local = getLocalLikes();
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
  const local = getLocalComments();
  const map = new Map();
  [...remoteComments, ...local].forEach(item => {
    if (!item?.id || !item?.productId) return;
    if (deleted.has(String(item.id))) return;
    map.set(String(item.id), item);
  });
  return Array.from(map.values()).sort((a, b) => Number(a.createdAt || 0) - Number(b.createdAt || 0));
}

async function fetchSocialData(forceRefresh = false) {
  if (!forceRefresh && (socialCache.likes.length || socialCache.comments.length)) {
    return {
      likes: mergeUniqueLikes(socialCache.likes),
      comments: mergeUniqueComments(socialCache.comments)
    };
  }
  try {
    const res = await fetch(`${GOOGLE_SCRIPT_URL}?type=social`);
    const data = await res.json();
    if (data && Array.isArray(data.likes) && Array.isArray(data.comments)) {
      socialCache = { likes: data.likes, comments: data.comments };
    }
  } catch (e) {
    console.warn("Fallback to local social storage:", e);
  }
  return {
    likes: mergeUniqueLikes(socialCache.likes),
    comments: mergeUniqueComments(socialCache.comments)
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
  saveLocalLikes(currentLikes);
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
    return Array.isArray(data) ? data.filter(p => !deleted.has(String(p.id))) : [];
  } catch (e) {
    console.error("Error loading products: ", e);
    return [];
  }
}

async function deleteProductById(productId, userEmail = null) {
  const pid = String(productId);
  addDeletedId(DELETED_PRODUCTS_KEY, pid);
  const payload = { action: "delete", id: pid };
  if (userEmail) payload.userEmail = userEmail;

  await fetch(GOOGLE_SCRIPT_URL, {
    method: "POST",
    mode: "no-cors",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify(payload)
  });
}

// ระบบหน้าแรก (Home) - ยิ่งคนกดใจเยอะ ยิ่งขึ้นแนะนำสูงๆ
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

// ระบบค้นหาสินค้า (Search)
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

// ระบบรายละเอียดสินค้า (Detail + Like + Comment + Owner Delete)
async function setupDetail() {
  const target = $("#product-detail");
  if (!target) return;
  const id = new URLSearchParams(location.search).get("id");
  const [products, social] = await Promise.all([fetchProductsFromGoogle(), fetchSocialData()]);
  socialCache = social;

  const user = getCurrentUser();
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

  $("#owner-delete-detail-btn")?.addEventListener("click", async () => {
    if (!confirm("ต้องการลบสินค้านี้ของคุณออกจากระบบใช่ไหมครับ?")) return;
    await deleteProductById(product.id, user.email);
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
          return `
            <div class="comment-item" data-comment-id="${escapeHTML(c.id)}">
              <div class="comment-head">
                <div>
                  <b>${escapeHTML(c.userName || "ผู้ใช้โรงเรียนภูเขียว")}</b>
                  <span class="comment-time">${escapeHTML(formatCommentTime(c.createdAt))}</span>
                </div>
                ${isMyComment ? `<button type="button" class="comment-delete-btn" data-delete-comment="${escapeHTML(c.id)}">ลบ</button>` : ""}
              </div>
              <p class="comment-body">${escapeHTML(c.content)}</p>
            </div>
          `;
        }).join("")
        : `<div class="empty-comment">ยังไม่มีความคิดเห็น มาเริ่มคอมเมนต์เป็นคนแรกกันเลย!</div>`;

      listEl.querySelectorAll("[data-delete-comment]").forEach(btn => {
        btn.addEventListener("click", async () => {
          const commentId = btn.dataset.deleteComment;
          if (!confirm("ต้องการลบความคิดเห็นนี้ใช่ไหมครับ?")) return;

          addDeletedId(DELETED_COMMENTS_KEY, commentId);
          const remaining = mergeUniqueComments(socialCache.comments).filter(c => String(c.id) !== String(commentId));
          socialCache.comments = remaining;
          saveLocalComments(remaining);
          renderComments();

          try {
            await fetch(GOOGLE_SCRIPT_URL, {
              method: "POST",
              mode: "no-cors",
              headers: { "Content-Type": "text/plain;charset=utf-8" },
              body: JSON.stringify({
                action: "delete_comment",
                id: commentId,
                userEmail: currentUser.email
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
    saveLocalComments(updated);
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

// ระบบเพิ่มสินค้า & รายการสินค้าของฉัน (Seller & My Listings)
function setupSeller() {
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
        await deleteProductById(pid, user.email);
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

// สินค้าที่ผู้ใช้กดถูกใจ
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

// ระบบ Admin
function setupAdmin() {
  const dashboard = $("#admin-dashboard");
  if (!dashboard) return;

  const renderAdmin = async () => {
    const products = await fetchProductsFromGoogle();
    const pending = products.filter(p => p.status === "pending");
    const approved = products.filter(p => p.status === "approved");

    const pendingTarget = $("#pending-products");
    const approvedTarget = $("#approved-products");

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
          <div class="admin-card-actions"><button class="btn btn-success" data-approve="${p.id}">อนุมัติ</button><button class="btn btn-danger" data-reject="${p.id}">ไม่อนุมัติ</button></div>
        </article>`;
      }).join("") : `<div class="empty-state">ไม่มีสินค้ารออนุมัติ</div>`;

      pendingTarget.querySelectorAll("[data-approve]").forEach(b => b.addEventListener("click", async () => {
        await fetch(GOOGLE_SCRIPT_URL, {
          method: "POST",
          mode: "no-cors",
          headers: { "Content-Type": "text/plain;charset=utf-8" },
          body: JSON.stringify({ action: "update", id: b.dataset.approve, status: "approved" })
        });
        setTimeout(renderAdmin, 1500);
      }));
      pendingTarget.querySelectorAll("[data-reject]").forEach(b => b.addEventListener("click", async () => {
        await fetch(GOOGLE_SCRIPT_URL, {
          method: "POST",
          mode: "no-cors",
          headers: { "Content-Type": "text/plain;charset=utf-8" },
          body: JSON.stringify({ action: "update", id: b.dataset.reject, status: "rejected" })
        });
        setTimeout(renderAdmin, 1500);
      }));
    }

    if (approvedTarget) {
      approvedTarget.innerHTML = approved.length ? approved.map(p => productCard(p, true)).join("") : `<div class="empty-state">ยังไม่มีสินค้าที่อนุมัติ</div>`;
      approvedTarget.querySelectorAll("[data-delete-id]").forEach(btn => {
        btn.addEventListener("click", async () => {
          if (confirm("ต้องการลบสินค้านี้ออกจากระบบใช่ไหมคะ?")) {
            await deleteProductById(btn.dataset.deleteId);
            alert("ลบสินค้าเรียบร้อยแล้วค่ะ! 🌸");
            setTimeout(renderAdmin, 1500);
          }
        });
      });
    }
  };

  const savedAdmin = localStorage.getItem("pk_admin_auth");
  if (savedAdmin) {
    renderAdmin();
  }
}

document.addEventListener('DOMContentLoaded', () => {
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