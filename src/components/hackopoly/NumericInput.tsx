'use client';

import { useEffect, useRef, type ComponentProps } from 'react';

type Props = Omit<ComponentProps<'input'>, 'type' | 'value' | 'defaultValue'> & {
    value?: number;
    defaultValue?: number;
    draft?: string;
    onNumber?: (value: number) => void;
};

// Let the browser hold incomplete edits (including blank and a lone minus).
// Only valid values reach the parent; native form validation blocks bad drafts.
export default function NumericInput({ value, defaultValue, draft, onNumber, step = 1, onChange, onBlur, onInvalid, ...props }: Props) {
    const ref = useRef<HTMLInputElement>(null);
    useEffect(() => {
        const input = ref.current;
        if (input && value !== undefined && input.valueAsNumber !== value) input.value = String(value);
    }, [value]);
    return <input {...props} ref={ref} type="number" step={step} {...(draft === undefined ? { defaultValue: value ?? defaultValue } : { value: draft })}
        onChange={event => {
            const input = event.currentTarget;
            if (input.validity.valid && Number.isFinite(input.valueAsNumber)) onNumber?.(input.valueAsNumber);
            onChange?.(event);
        }}
        onBlur={event => {
            const input = event.currentTarget;
            if (Number.isFinite(input.valueAsNumber)) input.value = String(input.valueAsNumber);
            onBlur?.(event);
        }}
        onInvalid={event => {
            const details = event.currentTarget.closest('details');
            if (details) details.open = true;
            onInvalid?.(event);
        }} />;
}
