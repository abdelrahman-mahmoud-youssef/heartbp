import { View } from 'react-native';

type ChangeEvent = { type: 'set' | 'dismissed' };
type OpenParams = {
  value: Date;
  mode: string;
  is24Hour?: boolean;
  onChange: (event: ChangeEvent, date?: Date) => void;
};

export const fakePicker = { opened: [] as OpenParams[] };

export const DateTimePickerAndroid = {
  open(params: OpenParams) {
    fakePicker.opened.push(params);
  },
};

export default function DateTimePicker(props: {
  value: Date;
  mode: string;
  onChange: (event: ChangeEvent, date?: Date) => void;
  testID?: string;
}) {
  return <View testID={props.testID ?? 'native-picker'} {...props} />;
}
