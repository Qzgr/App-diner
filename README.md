# MoneySplit PWA

Aplicación web progresiva para distribuir ingresos, administrar cuentas y cajitas, estimar rendimientos y sincronizar las preferencias entre dispositivos.

## Funciones

- Calculadora en tiempo real con moneda MXN, USD o EUR y métodos de presupuesto.
- Modo de cuenta única o múltiples cuentas; cada destino permite configurar institución, nombre, propósito, porcentaje asignado, tasa anual estimada y saldo inicial.
- Matriz de transferencias agrupada por institución, con una proyección orientativa a 12 meses sobre el saldo inicial y la aportación.
- Tema oscuro fintech por defecto y alternativa clara.
- Historial y configuración persistidos en `localStorage` y, al iniciar sesión, sincronizados en un documento privado por cuenta de Firebase Authentication.
- Service Worker para mantener disponible la aplicación y sus cálculos sin conexión. La autenticación y la sincronización requieren internet.

## Iniciar localmente

Sirve la carpeta desde un servidor local:

```sh
python3 -m http.server 8000
```

Abre `http://localhost:8000`. Se requiere un origen seguro (HTTPS o `localhost`) para la instalación PWA y el Service Worker.

## Activar Firebase

La integración usa el SDK modular de Firebase cargado desde el CDN oficial y la configuración web del proyecto MoneySplit.

1. En Firebase Console, habilita **Authentication → Google**.
2. Añade el dominio de despliegue (y `localhost` o `127.0.0.1`, según la dirección de prueba) a los dominios autorizados de Authentication.
3. Crea la base de datos de **Cloud Firestore**.
4. Publica las reglas de [firestore.rules](./firestore.rules) en Firestore antes de permitir que usuarios inicien sesión.
5. Despliega la aplicación en HTTPS. Analytics se inicia únicamente si el navegador lo soporta.

La app conserva el modo local si Firebase/CDN no está disponible. Con Google conectado, los datos se guardan bajo `users/{uid}/private/moneySplit`; las reglas impiden que otros usuarios lean o sobrescriban ese documento. La configuración web de Firebase se incluye en el cliente y no es un secreto: la protección de los datos depende de Authentication y las reglas de Firestore.

## Publicar en Firebase Hosting

El proyecto está configurado para publicar los archivos estáticos desde la raíz. Tras iniciar sesión con `firebase login`, ejecuta desde esta carpeta:

```sh
firebase deploy --only hosting
```

La configuración excluye del sitio `README.md`, `firestore.rules` y los archivos ocultos.

## Rendimientos y privacidad

Las tasas y los saldos son valores editables por el usuario, no datos bancarios en tiempo real. La proyección a 12 meses supone que la tasa anual indicada se mantiene y no incluye impuestos, comisiones ni aportaciones posteriores. No se realizan transferencias bancarias. La información local se conserva aunque se cierre sesión; la sincronización en la nube requiere conexión y una sesión Google activa.
