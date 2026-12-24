// firebase-config.js — オンライン対戦の通信に使う Firebase ウェブアプリ構成。
// money / pms と同じプロジェクトを使う。この値は公開情報（秘密鍵ではない）で、
// アクセスは Realtime Database のセキュリティルールで制御する（README「オンライン対戦の準備」を参照）。

export const firebaseConfig = {
  apiKey: 'AIzaSyCMmmRrrIUtVrtM9zTRdmO_5yQbvcW3qp8',
  authDomain: 'teamenergy-749ba.firebaseapp.com',
  databaseURL: 'https://teamenergy-749ba-default-rtdb.firebaseio.com',
  projectId: 'teamenergy-749ba',
  storageBucket: 'teamenergy-749ba.firebasestorage.app',
  messagingSenderId: '288794314201',
  appId: '1:288794314201:web:2ed0903bdfc5eaeef705c8',
  measurementId: 'G-CYTSBP4SQX',
};
