import { element, request, reportError, setupValidation } from "./shared.js";
const profile = element("#personal");
const modal = element("dialog");
const draftForm = element("#draft");
const title = element("#title");
const errorBox = element("#error");
const logout = element("#logout");
const activate = element("#activate");
const clearDraft = setupValidation(draftForm);
setupValidation(profile);
draftForm.oninput = () => element("#draft-error").hidden = true;
let drafts = [];
let editing = "";
function displayProfile(user) {
    const name = [user.first_name, user.last_name].filter(Boolean).join(" ");
    element("#avatar").textContent = ((user.first_name || user.email)[0] + (user.last_name?.[0] ?? "")).toUpperCase();
    element("#name").textContent = name || "Мой профиль";
    element("#email").textContent = user.email;
    element("#address").value = user.email;
    element("#first-name").value = user.first_name ?? "";
    element("#last-name").value = user.last_name ?? "";
    element("#phone").value = user.phone ?? "";
}
function edit(draft) {
    clearDraft();
    editing = draft?.id ?? "";
    title.value = draft?.title ?? "";
    element("#draft-title").textContent = draft ? "Название сайта" : "Новый сайт";
    element("#draft-error").hidden = true;
    modal.showModal();
    title.focus();
}
function displayDrafts() {
    element("#welcome").hidden = drafts.length > 0;
    element("#drafts").replaceChildren(...drafts.map(draft => {
        const card = document.createElement("article");
        const heading = document.createElement("h2");
        heading.textContent = draft.title;
        const state = document.createElement("small");
        state.textContent = "Черновик";
        const rename = document.createElement("button");
        rename.textContent = "Переименовать";
        rename.addEventListener("click", () => edit(draft));
        card.append(state, heading, rename);
        return card;
    }));
}
function displayPlan(until) {
    activate.hidden = !!until;
    const date = until && new Date(until);
    element("#period").textContent = date
        ? (date > new Date() ? "Действует до " : "Завершён ") + date.toLocaleDateString("ru-RU")
        : "30 дней бесплатно. Без карты и автоматического продления.";
}
function navigate() {
    const hash = location.hash.slice(1);
    const page = ["orders", "plan", "profile"].includes(hash) ? hash : "sites";
    document.querySelectorAll(".workspace section").forEach(section => {
        section.hidden = section.id !== page;
    });
    document.querySelectorAll("aside nav a").forEach(link => {
        if (link.hash === "#" + page)
            link.setAttribute("aria-current", "page");
        else
            link.removeAttribute("aria-current");
    });
    window.scrollTo(0, 0);
    if (hash === "new") {
        history.replaceState(null, "", "#sites");
        edit();
    }
}
async function run(task, button) {
    if (button?.disabled)
        return;
    if (button)
        button.disabled = true;
    const alert = modal.open ? element("#draft-error") : errorBox;
    alert.hidden = true;
    try {
        await task();
    }
    catch (error) {
        reportError(error, alert);
    }
    finally {
        if (button)
            button.disabled = false;
    }
}
element("#new-site").onclick = () => edit();
element(".cancel").onclick = () => modal.close();
draftForm.onsubmit = event => {
    event.preventDefault();
    void run(async () => {
        const data = new FormData(draftForm);
        data.set("id", editing);
        const saved = await request("draft", data);
        drafts = drafts.some(item => item.id === saved.id)
            ? drafts.map(item => item.id === saved.id ? saved : item) : [saved, ...drafts];
        displayDrafts();
        modal.close();
    }, element("#draft .login-submit"));
};
profile.oninput = () => {
    element("#saved").textContent = "";
    errorBox.hidden = true;
};
profile.onsubmit = event => {
    event.preventDefault();
    void run(async () => {
        element("#saved").textContent = "";
        displayProfile(await request("profile", new FormData(profile)));
        element("#saved").textContent = "Данные сохранены";
    }, element("#personal button"));
};
activate.onclick = () => run(async () => {
    const result = await request("trial", new FormData());
    displayPlan(result.trial_until);
}, activate);
logout.onclick = () => run(async () => {
    await request("logout", new FormData());
    location.replace("index.html");
}, logout);
window.addEventListener("pageshow", event => {
    if (event.persisted)
        location.reload();
});
void run(async () => {
    const account = await request("session");
    if (!account)
        return location.replace("index.html#login");
    logout.hidden = false;
    const data = await request("dashboard");
    drafts = data.drafts;
    displayProfile(account);
    displayPlan(data.trial_until);
    displayDrafts();
    element("main").hidden = false;
    navigate();
    window.addEventListener("hashchange", navigate);
});
