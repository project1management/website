# Firebase setup

1. Create a Firebase project in the Firebase Console.
2. In **Authentication → Sign-in method**, enable **Email/Password**.
3. In **Project settings → General**, register a Web app and copy its Firebase configuration values.
4. Replace the placeholder values in the clearly marked `firebaseConfig` object at the top of `app.js`. Use the exact `storageBucket` value shown in your project settings.
5. Create a Cloud Firestore database and deploy the rules in `firestore.rules` using **Firestore Database → Rules**.
6. Enable Firebase Storage and deploy `storage.rules` using **Storage → Rules**. Storage may require enabling billing depending on the project's current Firebase plan and region.
7. Serve the folder from localhost or host it on Firebase Hosting or another HTTPS origin. The modular Firebase SDK uses browser ES modules, which do not run reliably from a `file://` URL. For example, from this folder run `python -m http.server 8000`, then open `http://localhost:8000`.
8. Create a test account, then add a product. Authentication uses `browserSessionPersistence`; refreshing the current tab keeps the session, while closing the tab/session requires signing in again. The product app only loads after Firebase confirms the signed-in user.

## Data layout and access

- Firestore product documents live at `users/{uid}/products/{productId}`.
- Product image objects live at `users/{uid}/products/{productId}/{filename}` in Firebase Storage.
- The rules require `request.auth.uid == userId`; do not replace them with open/test rules in production.
- Existing `product-manager-products` localStorage data is offered for import after the first login. Only valid records with image data no larger than 2MB are imported; the source localStorage key is left untouched.
- Firebase web config values identify the project and are intended to be present in client code. Never put service-account credentials or private server keys in `app.js`.

## Account behavior

Passwords are sent only to Firebase Authentication and are never saved by this app. The client requests `browserSessionPersistence`, so a refresh in the current tab keeps the session, while a closed tab/session requires another login. Password reset uses Firebase's configured email action. Configure the authorized domains and email templates in the Firebase Console before production use.
