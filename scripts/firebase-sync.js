import { initializeApp } from 'https://www.gstatic.com/firebasejs/12.5.0/firebase-app.js';
import { getAnalytics, isSupported } from 'https://www.gstatic.com/firebasejs/12.5.0/firebase-analytics.js';
import {
    GoogleAuthProvider,
    browserLocalPersistence,
    getAuth,
    getRedirectResult,
    onAuthStateChanged,
    setPersistence,
    signInWithPopup,
    signInWithRedirect,
    signOut
} from 'https://www.gstatic.com/firebasejs/12.5.0/firebase-auth.js';
import {
    doc,
    getFirestore,
    onSnapshot,
    serverTimestamp,
    setDoc
} from 'https://www.gstatic.com/firebasejs/12.5.0/firebase-firestore.js';

const firebaseConfig = {
    apiKey: 'AIzaSyCQFOMHBztw6ndfJvR5hv5gAtLUDj_D614',
    authDomain: 'moneysplit-en-linea.firebaseapp.com',
    projectId: 'moneysplit-en-linea',
    storageBucket: 'moneysplit-en-linea.firebasestorage.app',
    messagingSenderId: '945316255461',
    appId: '1:945316255461:web:76133b227dc8de7d16e60c',
    measurementId: 'G-CRWQZXWY0Z'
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

const profilePath = userId => doc(db, 'users', userId, 'private', 'moneySplit');

function updateStatus(state, message, user = activeUser) {
    window.dispatchEvent(new CustomEvent('moneysplit:cloud-status', {
        detail: {
            state,
            signedIn: Boolean(user),
            user: user?.email || '',
            message
        }
    }));
}

function reportSyncError(error, operation) {
    console.error(`Firebase ${operation} falló.`, error);
    const message = error.code === 'permission-denied'
        ? 'Firebase rechazó el acceso. Revisa las reglas de Firestore del README.'
        : error.code === 'unavailable' || !navigator.onLine
            ? 'Sin conexión. Los cambios siguen guardados en este dispositivo.'
            : 'No se pudo completar la sincronización. Inténtalo de nuevo más tarde.';
    updateStatus(error.code === 'unavailable' || !navigator.onLine ? 'offline' : 'error', message);
}

async function writeCurrentData(user = activeUser) {
    if (!user || !navigator.onLine) {
        updateStatus(user ? 'offline' : 'signed-out');
        return;
    }

    pendingWrite = true;
    updateStatus('syncing');
    try {
        const appData = window.MoneySplitSync.getState();
        await setDoc(profilePath(user.uid), {
            appData,
            clientUpdatedAt: appData.updatedAt,
            schemaVersion: 2,
            updatedAt: serverTimestamp()
        });
        updateStatus('synced');
    } catch (error) {
        reportSyncError(error, 'write');
    } finally {
        pendingWrite = false;
    }
}

function scheduleWrite() {
    if (!activeUser) return;
    window.clearTimeout(syncTimer);
    syncTimer = window.setTimeout(() => writeCurrentData(), 650);
}

window.addEventListener('moneysplit:data-changed', scheduleWrite);

window.addEventListener('moneysplit:sign-in', async () => {
    try {
        updateStatus('syncing', 'Abriendo el acceso seguro de Google.', null);
        await signInWithPopup(auth, googleProvider);
    } catch (error) {
        if (error.code === 'auth/popup-blocked' || error.code === 'auth/operation-not-supported-in-this-environment') {
            try {
                await signInWithRedirect(auth, googleProvider);
                return;
            } catch (redirectError) {
                reportSyncError(redirectError, 'Google Sign-In');
                return;
            }
        }
        if (error.code === 'auth/popup-closed-by-user' || error.code === 'auth/cancelled-popup-request') {
            updateStatus(activeUser ? 'signed-in' : 'signed-out', 'Se canceló el inicio de sesión.');
            return;
        }
        reportSyncError(error, 'Google Sign-In');
    }
});

window.addEventListener('moneysplit:sign-out', async () => {
    try {
        await signOut(auth);
        updateStatus('signed-out', 'Se cerró la sesión. Tus datos locales se conservaron.', null);
    } catch (error) {
        reportSyncError(error, 'sign-out');
    }
});

window.addEventListener('online', () => {
    if (activeUser) {
        updateStatus('syncing', 'Conexión restaurada; comprobando tus datos.');
        scheduleWrite();
    } else {
        updateStatus('signed-out');
    }
});

window.addEventListener('offline', () => {
    if (activeUser) updateStatus('offline', 'Sin conexión. Los cambios se guardarán localmente y se sincronizarán al reconectarte.');
});

async function startFirebase() {
    try {
        await setPersistence(auth, browserLocalPersistence);
        getRedirectResult(auth).catch(error => reportSyncError(error, 'Google Sign-In'));
        onAuthStateChanged(auth, user => {
            activeUser = user;
            window.MoneySplitSyncUser = user?.email || null;
            if (unsubscribeProfile) unsubscribeProfile();
            unsubscribeProfile = null;
            firstSnapshot = true;
            if (!user) {
                updateStatus('signed-out');
                return;
            }

            updateStatus('signed-in', 'Cuenta conectada. Preparando sincronización.');
            unsubscribeProfile = onSnapshot(profilePath(user.uid), { includeMetadataChanges: true }, snapshot => {
                if (!navigator.onLine && snapshot.metadata.fromCache) {
                    updateStatus('offline', 'Sin conexión. Los cambios quedan guardados en este dispositivo.');
                    return;
                }
                if (!snapshot.exists()) {
                    if (snapshot.metadata.fromCache) return;
                    if (!pendingWrite) writeCurrentData(user);
                    return;
                }

                const profile = snapshot.data();
                if (!profile.appData || typeof profile.appData !== 'object') {
                    updateStatus('error', 'El documento de Firebase no tiene un formato de MoneySplit válido.');
                    return;
                }
                const remoteData = {
                    ...profile.appData,
                    updatedAt: Number(profile.clientUpdatedAt) || Number(profile.appData.updatedAt) || 0
                };
                const localData = window.MoneySplitSync.getState();
                if (firstSnapshot && localData.updatedAt > remoteData.updatedAt) {
                    firstSnapshot = false;
                    scheduleWrite();
                    return;
                }
                firstSnapshot = false;

                if (snapshot.metadata.hasPendingWrites) {
                    updateStatus('syncing', 'Guardando tus cambios en Firebase.');
                    return;
                }
                if (remoteData.updatedAt >= localData.updatedAt || !localData.updatedAt) {
                    window.MoneySplitSync.applyRemote(remoteData);
                    updateStatus('synced');
                } else {
                    scheduleWrite();
                }
            }, error => reportSyncError(error, 'listen'));
        }, error => reportSyncError(error, 'auth-state'));
    } catch (error) {
        reportSyncError(error, 'initialization');
    }
}

isSupported()
    .then(supported => {
        if (supported) getAnalytics(app);
    })
    .catch(error => console.error('Firebase Analytics no está disponible en este navegador.', error));

startFirebase();
