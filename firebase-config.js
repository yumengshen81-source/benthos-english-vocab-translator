/**
 * 全局配置文件
 *
 * 这个文件必须放在项目最外层，和 manifest.json 同级。
 * 它是 ES Module，由 background.js 通过 import 引入。
 */

// ============================================================
// 1. Firebase 配置（来自你提供的 Firebase 控制台配置）
// ============================================================
// 说明：apiKey 会随扩展一起打包，它本身不是服务端密钥。
// 真正的访问控制要依靠 Firestore Security Rules。
export const firebaseConfig = {
  apiKey: "YOUR_FIREBASE_API_KE",
  authDomain: "YOUR_PROJECT_ID.firebaseapp.com",
  projectId: "YOUR_PROJECT_ID",
  storageBucket: "YOUR_PROJECT_ID.firebasestorage.app",
  messagingSenderId: "YOUR_MESSAGING_SENDER_ID",
  appId: "YOUR_APP_ID"
};

// ============================================================
// 2. DeepSeek API 配置
// ============================================================
// 在这里填写你自己的 DeepSeek API Key。
// 获取地址：https://platform.deepseek.com/api_keys
export const DEEPSEEK_CONFIG = {
  apiKey: "YOUR_DEEPSEEK_API_KEY",
  apiBase: "https://api.deepseek.com",
  model: "deepseek-chat"
};

// ============================================================
// 3. Firestore 集合名
// ============================================================
export const VOCABULARY_COLLECTION = "vocabulary";
