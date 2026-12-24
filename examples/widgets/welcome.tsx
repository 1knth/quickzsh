import { Welcome } from "quickzsh/parts";

const color = "#34d399";

export default function WelcomeGuide() {
  return <Welcome color={color} file={import.meta.path} />;
}
