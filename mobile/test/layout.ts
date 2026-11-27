import type { screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

type Node = ReturnType<typeof screen.getByTestId>;

const PHYSICAL_KEYS =
  /^(left|right|marginLeft|marginRight|paddingLeft|paddingRight|borderLeft\w*|borderRight\w*)$/;

// Native RTL cannot be switched under Jest; a tree with only logical properties mirrors correctly.
export function physicalStyleKeys(root: Node): string[] {
  const found: string[] = [];
  const visit = (node: Node) => {
    for (const prop of ['style', 'contentContainerStyle']) {
      const style = StyleSheet.flatten(node.props[prop]) ?? {};
      found.push(...Object.keys(style).filter((key) => PHYSICAL_KEYS.test(key)));
    }
    node.children.forEach((child) => typeof child !== 'string' && visit(child));
  };
  visit(root);
  return found;
}
