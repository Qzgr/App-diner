import { getAnalytics, isSupported } from "https://www.gstatic.com/firebasejs/12.5.0/firebase-analytics.js";
import { initializeApp } from "https://www.gstatic.com/firebasejs/12.5.0/firebase-app.js";
import {
    GoogleAuthProvider,
    browserLocalPersistence,
    browserSessionPersistence,
    inMemoryPersistence,
    getAuth,
    getRedirectResult,
    onAuthStateChanged,
    setPersistence,
    signInWithPopup,
    signInWithRedirect,
    signOut,
} from "https://www.gstatic.com/firebasejs/12.5.0/firebase-auth.js";
import {
    doc,
    getFirestore,
    onSnapshot,
    serverTimestamp,
    setDoc,
} from "https://www.gstatic.com/firebasejs/12.5.0/firebase-firestore.js";

const firebaseConfig = {
    apiKey: "AIzaSyCQFOMHBztw6ndfJvR5hv5gAtLUDj_D614",
    authDomain: "moneysplit-en-linea.firebaseapp.com",
    databaseURL: "https://moneysplit-en-linea-default-rtdb.firebaseio.com",
    projectId: "moneysplit-en-linea",
    storageBucket: "moneysplit-en-linea.firebasestorage.app",
    messagingSenderId: "945316255461",
    appId: "1:945316255461:web:9fdfed4d9ebdbec716e60c",
    measurementId: "G-7X930MNMX6",
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const googleProvider = new GoogleAuthProvider();
let activeUser = null;
let unsubscribeProfile = null;
let syncTimer;
let firstSnapshot = true;
let pendingWrite = false;
let pendingLocal = false;
let lastSyncAt = 0;
let currentConflict = "";
let suppressRemoteApply = false;
let syncFallbackTimer = null;
let authSyncWatchdog = null;

function clearAuthSyncWatchdog() {
    if (authSyncWatchdog) {
        window.clearTimeout(authSyncWatchdog);
        authSyncWatchdog = null;
    }
}

function clearSyncFallback() {
    if (syncFallbackTimer) {
        window.clearTimeout(syncFallbackTimer);
        syncFallbackTimer = null;
    }
}

function startSyncFallback(operation) {
    clearSyncFallback();
    syncFallbackTimer = window.setTimeout(() => {
        reportSyncError({ code: "sync-timeout", message: `No llegó respuesta de ${operation}.` }, operation);
    }, 15000);
}

const profilePath = userId => doc(db, "users", userId, "private", "moneySplit");

function updateStatus(state, message, user = activeUser, extra = {}) {
    window.dispatchEvent(
        new CustomEvent("moneysplit:cloud-status", {
            detail: {
                state,
                signedIn: Boolean(user),
                user: user?.email || "",
                message,
                pending: pendingLocal,
                lastSync: lastSyncAt,
                conflict: currentConflict,
                ...extra,
            },
        }),
    );
}

function reportSyncError(error, operation) {
    console.error(`Firebase ${operation} falló.`, error);
    const code = error?.code || "unknown";
    const messages = {
        "auth/unauthorized-domain":
            "El dominio de esta página no está autorizado en Firebase Authentication. Agrega este hostname en Authorized domains.",
        "auth/operation-not-supported-in-this-environment":
            "Este navegador bloquea el inicio mediante ventana emergente. Usa la redirección segura.",
        "auth/popup-blocked":
            "El navegador bloqueó la ventana de Google. Permite ventanas emergentes y vuelve a intentarlo.",
        "auth/popup-closed-by-user": "Se cerró el inicio de sesión antes de completarlo.",
        "auth/cancelled-popup-request": "Se canceló el inicio de sesión.",
        "auth/network-request-failed": "No se pudo contactar con Google. Revisa tu conexión e inténtalo nuevamente.",
        "auth/configuration-not-found":
            "Firebase no encontró la configuración de autenticación. Revisa los proveedores habilitados.",
        "auth/invalid-api-key": "La clave API configurada en Firebase no es válida.",
        "sync-timeout":
            "Firebase tardó demasiado en responder. Comprueba internet, el dominio autorizado y las reglas de Firestore.",
        "permission-denied": "Firebase rechazó el acceso. Revisa Authentication y las reglas de Firestore.",
    };
    clearSyncFallback();
    const message =
        messages[code] ||
        (code === "unavailable" || !navigator.onLine
            ? "Sin conexión. Los cambios siguen guardados en este dispositivo."
            : `No se pudo completar la sincronización (${code}). Inténtalo de nuevo más tarde.`);
    updateStatus(code === "unavailable" || !navigator.onLine ? "offline" : "error", message);
}

async function writeCurrentData(user = activeUser) {
    if (!user || !navigator.onLine) {
        updateStatus(user ? "offline" : "signed-out");
        return;
    }

    pendingWrite = true;
    updateStatus("syncing");
    try {
        const appData = window.MoneySplitSync.getState();
        startSyncFallback("Firestore write");
        let timeoutError;
        await Promise.race([
            setDoc(profilePath(user.uid), {
                appData,
                clientUpdatedAt: appData.updatedAt,
                updatedByDeviceId: appData.updatedByDeviceId || window.MoneySplitSync.getDeviceId(),
                revision: appData.revision || 0,
                sectionUpdatedAt: appData.sectionUpdatedAt || {},
                schemaVersion: 3,
                updatedAt: serverTimestamp(),
            }),
            new Promise((_, reject) => {
                timeoutError = new Error("Timeout al escribir en Firestore");
                timeoutError.code = "sync-timeout";
                window.setTimeout(() => reject(timeoutError), 15000);
            }),
        ]);
        clearSyncFallback();
        pendingLocal = false;
        lastSyncAt = Date.now();
        window.MoneySplitSync.markSynced();
        clearAuthSyncWatchdog();
        updateStatus("synced", "Tus datos se sincronizaron con la cuenta privada.");
    } catch (error) {
        reportSyncError(error, "write");
    } finally {
        pendingWrite = false;
    }
}

function scheduleWrite() {
    if (!activeUser) return;
    pendingLocal = true;
    window.clearTimeout(syncTimer);
    syncTimer = window.setTimeout(() => writeCurrentData(), 650);
}

window.addEventListener("moneysplit:local-reset", () => {
    suppressRemoteApply = true;
});
window.addEventListener("moneysplit:data-changed", event => {
    suppressRemoteApply = false;
    pendingLocal = true;
    scheduleWrite(event);
});

async function configureAuthPersistence() {
    try {
        await setPersistence(auth, browserLocalPersistence);
    } catch (localError) {
        console.warn("Firebase persistencia local no disponible.", localError);
        try {
            await setPersistence(auth, browserSessionPersistence);
        } catch (sessionError) {
            console.warn("Firebase persistencia de sesión no disponible.", sessionError);
            await setPersistence(auth, inMemoryPersistence);
        }
    }
}

window.addEventListener("moneysplit:sign-in", async () => {
    updateStatus("syncing", "Abriendo el acceso seguro de Google.", null);

    const startRedirectFallback = async () => {
        try {
            await signInWithRedirect(auth, googleProvider);
        } catch (redirectError) {
            reportSyncError(redirectError, "Google Sign-In");
        } finally {
            if (!location.hash.includes("authredirect") && !location.hostname.endsWith("github.io")) {
                updateStatus(activeUser ? "signed-in" : "signed-out", activeUser ? "Sesión restaurada." : "El inicio de sesión terminó. Si no continuó, revisa el estado de Google.");
            }
        }
    };

    const hostedOnGitHubPages = location.hostname.endsWith("github.io");
    if (hostedOnGitHubPages || navigator.userAgent.toLower?.().includes("; wv") || !window.isSecureContext) {
        await startRedirectFallback();
        return;
    }

    try {
        await signInWithPopup(auth, googleProvider);
    } catch (error) {
        if ([
            "auth/popup-blocked",
            "auth/popup-closed-by-user",
            "auth/cancelled-popup-request",
            "auth/operation-not-supported-in-this-environment",
        ].includes(error.code)) {
            if (error.code === "auth/popup-closed-by-user" || error.code === "auth/cancelled-popup-request") {
                updateStatus(activeUser ? "signed-in" : "signed-out", "Se canceló el inicio de sesión.");
                return;
            }
            await startRedirectFallback();
            return;
        }
        reportSyncError(error, "Google Sign-In");
    } finally {
        if (activeUser) {
            updateStatus("signed-in", "Google conectó tu cuenta correctamente.", activeUser);
        } else if (document.visibilityState === "visible") {
            updateStatus("signed-out", "El inicio de sesión terminó. Puedes intentarlo nuevamente.");
        }
    }
});

window.addEventListener("moneysplit:sign-out", async () => {
    try {
        await signOut(auth);
        updateStatus("signed-out", "Se cerró la sesión. Tus datos locales se conservaron.", null);
    } catch (error) {
        reportSyncError(error, "sign-out");
    }
});

window.addEventListener("online", () => {
    if (activeUser) {
        updateStatus("syncing", "Conexión restaurada; comprobando tus datos.");
        scheduleWrite();
    } else {
        updateStatus("signed-out");
    }
});

window.addEventListener("offline", () => {
    if (activeUser)
        updateStatus(
            "offline",
            "Sin conexión. Los cambios se guardarán localmente y se sincronizarán al reconectarte.",
        );
});

async function startFirebase() {
    try {
        await configureAuthPersistence();
        getRedirectResult(auth)
            .then(result => {
                if (result?.user) updateStatus("signed-in", "Google conectó tu cuenta correctamente.", result.user);
                else updateStatus("signed-out", "Inicio de sesión local listo. Puedes conectar Google.");
            })
            .catch(error => reportSyncError(error, "Google Sign-In"));
        onAuthStateChanged(
            auth,
            user => {
                activeUser = user;
                window.MoneySplitSyncUser = user?.email || null;
                if (unsubscribeProfile) unsubscribeProfile();
                unsubscribeProfile = null;
                firstSnapshot = true;
                if (!user) {
                    updateStatus("signed-out");
                    return;
                }

                updateStatus("signed-in", "Cuenta conectada. Preparando sincronización.");
                clearAuthSyncWatchdog();
                authSyncWatchdog = window.setTimeout(() => {
                    updateStatus(
                        "error",
                        "Firestore no respondió después de iniciar sesión. Comprueba tu conexión, las reglas y que la base Firestore exista.",
                    );
                }, 15000);
                startSyncFallback("Firestore listener");
                unsubscribeProfile = onSnapshot(
                    profilePath(user.uid),
                    { includeMetadataChanges: true },
                    snapshot => {
                        if (suppressRemoteApply) {
                            updateStatus(
                                "signed-in",
                                "Datos locales reiniciados. Los datos remotos no se modificaron.",
                            );
                            return;
                        }
                        if (snapshot.metadata.fromCache) {
                            if (!navigator.onLine) {
                                updateStatus(
                                    "offline",
                                    "Sin conexión. Los cambios quedan guardados en este dispositivo.",
                                );
                            }
                            return;
                        }
                        clearSyncFallback();
                        clearAuthSyncWatchdog();
                        if (!snapshot.exists()) {
                            if (snapshot.metadata.fromCache) return;
                            if (!pendingWrite) writeCurrentData(user);
                            return;
                        }

                        const profile = snapshot.data();
                        if (!profile.appData || typeof profile.appData !== "object") {
                            updateStatus("error", "El documento de Firebase no tiene un formato de MoneySplit válido.");
                            return;
                        }
                        const remoteData = {
                            ...profile.appData,
                            updatedAt: Number(profile.clientUpdatedAt) || Number(profile.appData.updatedAt) || 0,
                            updatedByDeviceId:
                                profile.updatedByDeviceId || profile.appData.updatedByDeviceId || "legacy",
                            revision: Number(profile.revision) || Number(profile.appData.revision) || 0,
                            sectionUpdatedAt: profile.sectionUpdatedAt || profile.appData.sectionUpdatedAt || {},
                        };
                        firstSnapshot = false;

                        if (snapshot.metadata.hasPendingWrites) {
                            pendingLocal = true;
                            updateStatus("syncing", "Guardando tus cambios en Firebase.");
                            return;
                        }

                        const result = window.MoneySplitSync.mergeRemote(remoteData);
                        window.MoneySplitSync.markSynced();
                        lastSyncAt = Date.now();
                        pendingLocal = false;
                        if (result.conflictSections.length) {
                            const names = result.conflictSections.join(", ");
                            currentConflict = `Otro dispositivo (${String(result.remoteDeviceId).slice(0, 8)}) cambió simultáneamente: ${names}. Se conservó tu versión local y se guardó una copia remota recuperable.`;
                            updateStatus(
                                "synced",
                                "Sincronización terminada con un conflicto resuelto por tu dispositivo.",
                            );
                        } else {
                            currentConflict = "";
                            updateStatus(
                                "synced",
                                "Datos actualizados con seguridad desde otra sección o dispositivo.",
                            );
                        }
                    },
                    error => {
                        clearAuthSyncWatchdog();
                        reportSyncError(error, "listen");
                    },
                );
            },
            error => reportSyncError(error, "auth-state"),
        );
    } catch (error) {
        reportSyncError(error, "initialization");
    }
}

isSupported()
    .then(supported => {
        if (supported) getAnalytics(app);
    })
    .catch(error => console.error("Firebase Analytics no está disponible en este navegador.", error));

startFirebase();
