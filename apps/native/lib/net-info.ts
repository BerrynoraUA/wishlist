import type { NetInfoState } from "@react-native-community/netinfo";

export function isNetInfoOnline(state: Pick<NetInfoState, "isConnected">) {
  return state.isConnected !== false;
}
