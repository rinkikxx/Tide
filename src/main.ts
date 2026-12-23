import { element, request, reportError, setupValidation, type Account } from "./shared.js";

type Mode = "login" | "register";
const dialog = element<HTMLDialogElement>("#login-dialog");
const form = element<HTMLFormElement>("#login-form");
const openButton = element<HTMLButtonElement>("#open-login");
const switchButton = element<HTMLButtonElement>("#auth-switch");
const submit = element<HTMLButtonElement>(".login-submit");
const email = element<HTMLInputElement>("#login-email");
const password = element<HTMLInputElement>("#login-password");
const message = element("#login-message");
const clearErrors = setupValidation(form);
form.addEventListener("input", () => message.hidden = true);
let mode: Mode = "login";

function render(next: Mode): void {
    clearErrors();
    mode = next;
    const register = mode === "register";
    message.hidden = true;
    password.value = "";
    password.autocomplete = register ? "new-password" : "current-password";
    password.placeholder = register ? "От 8 до 128 символов" : "Введите пароль";
    element("#login-title").textContent = register ? "Регистрация" : "Войти в ТАЙД";
    element(".login-description").textContent = register
        ? "Введите почту и придумайте пароль." : "Ваш сайт и заказы всегда под рукой.";
    element("#submit-label").textContent = register ? "Создать аккаунт" : "Войти";
    element("#auth-question").textContent = register ? "Уже есть аккаунт?" : "Первый раз в ТАЙД?";
    switchButton.textContent = register ? "Войти" : "Создать аккаунт";
    if (!dialog.open) dialog.showModal();
    email.focus();
}

const ready = request<Account | null>("session").catch(error => {
    reportError(error, element("#session-error"));
    return null;
});
ready.then(account => {
    if (account) {
        openButton.textContent = "Мой кабинет";
        openButton.removeAttribute("aria-haspopup");
        openButton.removeAttribute("aria-controls");
    } else if (location.hash === "#expired" || location.hash === "#login") {
        render("login");
        if (location.hash === "#expired") {
            message.textContent = "Сеанс истёк. Войдите снова.";
            message.hidden = false;
        }
        history.replaceState(null, "", location.pathname);
    }
});

openButton.addEventListener("click", async () => {
    if (await ready) location.assign("account.html");
    else render("login");
});
element("#create-site").addEventListener("click", async () => {
    if (await ready) location.assign("account.html#new");
    else render("register");
});
switchButton.addEventListener("click", () => render(mode === "register" ? "login" : "register"));
element("#close-login").addEventListener("click", () => dialog.close());
dialog.addEventListener("click", event => {
    const { left, right, top, bottom } = dialog.getBoundingClientRect();
    if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) {
        dialog.close();
    }
});
dialog.addEventListener("close", () => form.reset());
form.addEventListener("submit", async event => {
    event.preventDefault();
    if (submit.disabled) return;
    submit.disabled = switchButton.disabled = true;
    message.hidden = true;
    try {
        const account = await request<Account>(mode, new FormData(form));
        location.assign(account.first_name ? "account.html" : "account.html#profile");
    } catch (error) {
        reportError(error, message);
    } finally {
        submit.disabled = switchButton.disabled = false;
    }
});
