import { useEffect, useRef, useState } from "react"
import { useWindowDimensions } from "react-native"
import { useRouter } from "expo-router"
import { DetailDrawer } from "component/detail-drawer"
import Notifications from "feature/notification/screen/notifications"
export default function NotificationScreen() {
  const desktop = useWindowDimensions().width >= 1000
  const [open, setOpen] = useState(true)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const router = useRouter()
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current)
    },
    [],
  )
  const close = () => {
    if (!open) return
    setOpen(false)
    timer.current = setTimeout(
      () => (router.canGoBack() ? router.back() : router.replace("/")),
      220,
    )
  }
  return desktop ? (
    <DetailDrawer
      visible={open}
      testID="notification-drawer"
      title="Notifications"
      subtitle="Approvals, stock and equipment activity"
      label="Activity"
      scroll={false}
      onClose={close}
    >
      <Notifications embedded />
    </DetailDrawer>
  ) : (
    <Notifications />
  )
}
