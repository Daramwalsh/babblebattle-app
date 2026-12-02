import { useLocalSearchParams } from "expo-router";
import { BoardScreen } from "../../src/screens/BoardScreen";

export default function GameRoute() {
  const { gameId } = useLocalSearchParams<{ gameId: string }>();
  return <BoardScreen gameId={gameId} />;
}
