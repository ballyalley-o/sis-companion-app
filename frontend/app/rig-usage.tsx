import { Redirect } from "expo-router"
import { PATH } from "route/path"

export default function RigUsageRedirect() {
  return <Redirect href={{ pathname: PATH.RIG_ACCOUNT, params: { tab: "usage" } }} />
}
