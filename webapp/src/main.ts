import "./ui/styles.css";
import { APP_NAME } from "./config";
import { mount } from "./ui/app";

const root = document.getElementById("app")!;
const phone = /iPhone|iPod|Android.+Mobile|Windows Phone/i.test(navigator.userAgent) || (matchMedia("(pointer: coarse)").matches && Math.min(screen.width, screen.height) < 600);

if (phone) {
  root.innerHTML = `<main class="page narrow" style="min-height:100vh;justify-content:center;text-align:left">
    <div class="hero-brand"><img class="hero-mk" src="/logo.svg" alt="" width="44" height="44"><span class="hero-name">${APP_NAME}</span></div>
    <h1 class="h-display">${APP_NAME} needs a computer</h1>
    <p class="lede">Comparing documents side by side doesn't fit on a phone screen. Open this page on a laptop or desktop computer.</p></main>`;
} else mount(root);
