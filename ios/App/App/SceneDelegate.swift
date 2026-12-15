import Security
import UserNotifications
import UIKit
import Capacitor

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?
    private var controller: BattleViewController? { window?.rootViewController as? BattleViewController }

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        if controller == nil {
            window = UIWindow(windowScene: windowScene)
            window?.rootViewController = BattleViewController()
        }
        window?.makeKeyAndVisible()
        controller?.loadViewIfNeeded()
        controller?.mobile.open(connectionOptions.urlContexts.first?.url)
        if let response = connectionOptions.notificationResponse,
           response.actionIdentifier == UNNotificationDefaultActionIdentifier {
            let info = response.notification.request.content.userInfo
            let body = info["body"] as? [String: Any]
            let path = body?["url"] as? String ?? info["url"] as? String ?? "/dashboard"
            controller?.mobile.open(URL(string: path))
        }
        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        controller?.mobile.open(URLContexts.first?.url)
        SceneDelegateProxy.shared.scene(scene, openURLContexts: URLContexts)
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }
}

final class BattleViewController: CAPBridgeViewController {
    let mobile = BattleMobilePlugin()

    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(mobile)
        webView?.allowsBackForwardNavigationGestures = true
    }
}

@objc(BattleMobilePlugin)
final class BattleMobilePlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "BattleMobilePlugin"
    let jsName = "BattleMobile"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "installation", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "badge", returnType: CAPPluginReturnPromise)
    ]

    func open(_ url: URL?) {
        guard let url else { return }
        notifyListeners("link", data: ["url": url.absoluteString], retainUntilConsumed: true)
    }

    @objc func badge(_ call: CAPPluginCall) {
        let count = max(0, call.getInt("count") ?? 0)
        DispatchQueue.main.async {
            if #available(iOS 16.0, *) {
                UNUserNotificationCenter.current().setBadgeCount(count) { error in
                    if let error { call.reject(error.localizedDescription) } else { call.resolve() }
                }
            } else {
                UIApplication.shared.applicationIconBadgeNumber = count
                call.resolve()
            }
        }
    }

    @objc func installation(_ call: CAPPluginCall) {
        // Store a persistent native installation identifier.
        let key = "BabbleBattleInstallationUUIDKey"
        let bytes = Data(key.utf8)
        var query: [CFString: Any] = [
            kSecClass: kSecClassGenericPassword, kSecAttrService: Bundle.main.bundleIdentifier!,
            kSecAttrAccount: bytes, kSecAttrGeneric: bytes, kSecReturnData: true
        ]
        var value: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &value)
        let id: String
        if status == errSecSuccess, let data = value as? Data, let saved = String(data: data, encoding: .utf8) {
            id = saved
        } else if status == errSecItemNotFound {
            id = UserDefaults.standard.string(forKey: key) ?? UUID().uuidString
            query.removeValue(forKey: kSecReturnData)
            query[kSecValueData] = Data(id.utf8)
            query[kSecAttrAccessible] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
            guard SecItemAdd(query as CFDictionary, nil) == errSecSuccess else {
                call.reject("Cannot save notification installation")
                return
            }
        } else {
            call.reject("Notification installation unavailable")
            return
        }
        #if DEBUG
        let development = true
        #else
        let development = false
        #endif
        call.resolve(["deviceId": id.lowercased(), "development": development])
    }
}
