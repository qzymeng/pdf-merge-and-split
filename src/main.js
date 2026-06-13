import { createApp } from 'vue';
import ElementPlus from 'element-plus';
import 'element-plus/dist/index.css';
import App from './App.vue';
import './style.css';

// Polyfill for Uint8Array.prototype.toHex (ES2024 proposal)
// Some modern libraries (like pdfjs-dist 5+) assume this exists, 
// causing crashes in browsers that haven't implemented it yet.
if (typeof Uint8Array !== 'undefined' && !Uint8Array.prototype.toHex) {
  Uint8Array.prototype.toHex = function() {
    return Array.from(this)
      .map(b => b.toString(16).padStart(2, '0'))
      .join('');
  };
}

const app = createApp(App);
app.use(ElementPlus);
app.mount('#app');
