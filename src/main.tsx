import { createRoot } from "react-dom/client";
import { TetrisGame } from "./tetris-game";
import "./styles.css";

createRoot(document.getElementById("root")!).render(<TetrisGame />);
