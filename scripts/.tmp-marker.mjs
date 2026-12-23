// 임시 도우미 — 에뮬레이터에서 자동 백업 표지(classData/autoBackup)를 보고·바꿔 본다. 여러 기기 확인이 끝나면 지운다.
import { initializeApp } from "firebase/app";
import { getAuth, connectAuthEmulator, signInWithEmailAndPassword } from "firebase/auth";
import { getFirestore, connectFirestoreEmulator, doc, setDoc, getDoc } from "firebase/firestore";
const app = initializeApp({ apiKey: "fake-api-key", projectId: "nd-cf543" });
const auth = getAuth(app); const db = getFirestore(app);
connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
connectFirestoreEmulator(db, "127.0.0.1", 8080);
await signInWithEmailAndPassword(auth, "whata2mazing1@gmail.com", "emulator-only-password");
const ref = doc(db, "classData", "autoBackup");
const [cmd, arg] = process.argv.slice(2);
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date());
const ago = (n) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date(Date.now() - n * 86400000));
if (cmd === "claim") await setDoc(ref, { day: ago(1), claimDay: today, claimAt: Date.now() - Number(arg) * 60000 }, { merge: true });
if (cmd === "oldextra") await setDoc(ref, { extraDay: ago(Number(arg)) }, { merge: true });
const s = await getDoc(ref);
console.log("marker:", s.exists() ? JSON.stringify(s.data()) : "(없음)");
process.exit(0);
