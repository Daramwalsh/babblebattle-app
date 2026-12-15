import UIKit
import UserNotifications
import Capacitor

@main
class AppDelegate: UIResponder, UIApplicationDelegate {

    var window: UIWindow?

    func application(
        _ application: UIApplication,
        didReceiveRemoteNotification userInfo: [AnyHashable: Any],
        fetchCompletionHandler completionHandler:
            @escaping (UIBackgroundFetchResult) -> Void
    ) {
        guard userInfo["action"] as? String == "clear",
              let gameId = userInfo["game_id"] as? String,
              !gameId.isEmpty else {
            completionHandler(.noData)
            return
        }

        let center = UNUserNotificationCenter.current()

        center.getDeliveredNotifications { notifications in
            let identifiers = notifications.filter { notification in
                let data = notification.request.content.userInfo

                return data["game_id"] as? String == gameId ||
                    data["tag"] as? String == "game-" + gameId
            }.map { $0.request.identifier }

            center.removeDeliveredNotifications(
                withIdentifiers: identifiers
            )

            completionHandler(
                identifiers.isEmpty ? .noData : .newData
            )
        }
    }


    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken token: Data) {
        NotificationCenter.default.post(name: .capacitorDidRegisterForRemoteNotifications, object: token)
    }

    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        NotificationCenter.default.post(name: .capacitorDidFailToRegisterForRemoteNotifications, object: error)
    }

    func application(_ application: UIApplication,
                     configurationForConnecting connectingSceneSession: UISceneSession,
                     options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        let config = UISceneConfiguration(name: "Default Configuration",
                                          sessionRole: connectingSceneSession.role)
        config.delegateClass = SceneDelegate.self
        return config
    }
}
