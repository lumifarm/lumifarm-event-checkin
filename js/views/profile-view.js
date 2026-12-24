import { auth } from "../firebase-config.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.13.0/firebase-auth.js";
import { getMyProfile, updateMyProfile, validateProfileFields } from "../profile.js";
import { createConsentField, PRIVACY_NOTICE_VERSION } from "../privacyNotice.js";

export function renderProfile(container) {
  container.innerHTML = `
    <div class="max-w-md mx-auto">
      <p id="profile-login-prompt" class="hidden text-center text-gray-500 py-16">請先登入以維護個人資料。</p>
      <div id="profile-section" class="hidden">
        <h1 class="text-2xl font-bold text-gray-800 my-4">🪴 資料維護</h1>
        <p class="text-sm text-gray-600 mb-4">
          活動需要幫參加者辦理保險，報名前請先填寫以下真實資料。這些資料只有你自己和主辦方看得到，只提供給承辦活動保險的保險公司，之後可以隨時回來這裡修改。
          資料怎麼使用、保存多久、怎麼要求刪除，請看<a href="https://www.lumifarm.org/privacy/" target="_blank" rel="noopener" class="underline text-emerald-700">隱私權與個資保護</a>。
        </p>
        <div id="profile-consent" class="hidden card rounded-xl p-5 mb-4 space-y-2">
          <p class="text-sm font-bold text-gray-800">填寫資料前，請先閱讀並同意個人資料告知</p>
        </div>
        <form id="profile-form" class="card rounded-xl p-5 space-y-3">
          <fieldset id="profile-fields" disabled class="space-y-3 disabled:opacity-50">
          <div>
            <label class="text-sm text-gray-600 block mb-1">真實姓名</label>
            <input id="pf-realname" type="text" required class="w-full border rounded-lg p-2" />
          </div>
          <div>
            <label class="text-sm text-gray-600 block mb-1">身分證字號</label>
            <input id="pf-nationalid" type="text" required maxlength="10" placeholder="A123456789" class="w-full border rounded-lg p-2" />
          </div>
          <div>
            <label class="text-sm text-gray-600 block mb-1">出生年月日</label>
            <input id="pf-birthdate" type="date" required class="w-full border rounded-lg p-2" />
          </div>
          <button type="submit" id="profile-submit" class="btn-primary w-full">儲存</button>
          </fieldset>
          <p id="profile-saved-msg" class="hidden text-sm text-emerald-700 text-center">已儲存！</p>
        </form>
      </div>
    </div>`;

  const loginPrompt = container.querySelector("#profile-login-prompt");
  const section = container.querySelector("#profile-section");
  const form = container.querySelector("#profile-form");
  const realNameInput = container.querySelector("#pf-realname");
  const nationalIdInput = container.querySelector("#pf-nationalid");
  const birthDateInput = container.querySelector("#pf-birthdate");
  const submitBtn = container.querySelector("#profile-submit");
  const savedMsg = container.querySelector("#profile-saved-msg");

  const consentBox = container.querySelector("#profile-consent");
  // 一開始先停用，等讀到已存的資料才開放輸入，不然讀完會把剛輸入的內容蓋掉
  const fieldset = container.querySelector("#profile-fields");

  // 以前註冊、還沒有同意紀錄的會員：同意之後才能填寫或修改
  let needsConsent = false;
  const consent = createConsentField({
    onChange: (agreed) => {
      fieldset.disabled = !agreed;
    },
  });
  consentBox.appendChild(consent.element);

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    savedMsg.classList.add("hidden");
    const fields = {
      realName: realNameInput.value,
      nationalId: nationalIdInput.value,
      birthDate: birthDateInput.value,
    };
    const error = validateProfileFields(fields);
    if (error) {
      alert(error);
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = "儲存中...";
    try {
      await updateMyProfile(fields, { newConsentVersion: needsConsent ? PRIVACY_NOTICE_VERSION : null });
      needsConsent = false;
      consentBox.classList.add("hidden");
      savedMsg.classList.remove("hidden");
    } catch (err) {
      alert("儲存失敗：" + err.message);
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = "儲存";
    }
  });

  async function render(user) {
    if (!user) {
      loginPrompt.classList.remove("hidden");
      section.classList.add("hidden");
      return;
    }
    loginPrompt.classList.add("hidden");
    section.classList.remove("hidden");

    const profile = await getMyProfile();
    realNameInput.value = profile?.realName || "";
    nationalIdInput.value = profile?.nationalId || "";
    birthDateInput.value = profile?.birthDate || "";
    needsConsent = !profile?.privacyConsentAt;
    consentBox.classList.toggle("hidden", !needsConsent);
    fieldset.disabled = needsConsent && !consent.isAgreed();
  }

  const unsubscribe = onAuthStateChanged(auth, render);
  return () => unsubscribe();
}
