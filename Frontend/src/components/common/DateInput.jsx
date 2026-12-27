import React, { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import DatePicker from 'react-datepicker';
import 'react-datepicker/dist/react-datepicker.css';
import './DateInput.css';
import { formatDateToYMD, parseYmdOrDate } from '../../utils/dateUtils';

const PORTAL_ID = 'oviaan-datepicker-portal';

const ensurePortalRoot = () => {
  if (typeof document === 'undefined') return;
  if (!document.getElementById(PORTAL_ID)) {
    const portalEl = document.createElement('div');
    portalEl.id = PORTAL_ID;
    document.body.appendChild(portalEl);
  }
};

const CustomHtmlDateInput = forwardRef(
  ({ className = '', size, style, title, 'aria-label': ariaLabel, ...props }, ref) => (
    <input
      ref={ref}
      type="text"
      inputMode="numeric"
      autoComplete="off"
      size={size}
      style={style}
      title={title}
      aria-label={ariaLabel}
      className={className}
      {...props}
    />
  )
);

CustomHtmlDateInput.displayName = 'CustomHtmlDateInput';

/**
 * Reusable calendar & typed date input enforcing DD/MM/YYYY display across all browsers
 * while preserving ISO YYYY-MM-DD strings in state and change events.
 */
const DateInput = forwardRef(
  (
    {
      value,
      onChange,
      name = '',
      id,
      className = '',
      wrapperClassName,
      placeholder = 'DD/MM/YYYY',
      disabled = false,
      readOnly = false,
      required = false,
      min,
      max,
      title,
      style,
      onKeyDown,
      onBlur,
      'aria-label': ariaLabel,
    },
    ref
  ) => {
    const pickerRef = useRef(null);

    if (typeof document !== 'undefined') {
      ensurePortalRoot();
    }

    useEffect(() => {
      ensurePortalRoot();
    }, []);

    useImperativeHandle(ref, () => ({
      showPicker: () => {
        if (!disabled && !readOnly) {
          pickerRef.current?.setOpen?.(true);
        }
      },
      focus: () => {
        pickerRef.current?.setFocus?.();
        pickerRef.current?.input?.focus?.();
      },
      blur: () => {
        pickerRef.current?.input?.blur?.();
      },
    }));

    const selectedDate = useMemo(() => parseYmdOrDate(value), [value]);
    const minDate = useMemo(() => parseYmdOrDate(min) || undefined, [min]);
    const maxDate = useMemo(() => parseYmdOrDate(max) || undefined, [max]);

    const hasWidthClass = /\b(?:w-|flex-1|grow|min-w-)/.test(className);
    const resolvedWrapperClassName =
      wrapperClassName !== undefined
        ? wrapperClassName
        : /\bflex-1\b/.test(className)
        ? 'flex-1'
        : /\bw-full\b/.test(className)
        ? 'w-full'
        : 'inline-block';

    const handleDateChange = (date) => {
      if (!onChange) return;
      const ymd = formatDateToYMD(date);
      const targetPayload = {
        name: name || '',
        value: ymd,
        id: id || '',
      };
      onChange({
        target: targetPayload,
        currentTarget: targetPayload,
      });
    };

    return (
      <DatePicker
        ref={pickerRef}
        selected={selectedDate}
        onChange={handleDateChange}
        onKeyDown={onKeyDown}
        onBlur={onBlur}
        dateFormat={['dd/MM/yyyy', 'dd-MM-yyyy', 'ddMMyyyy', 'd/M/yyyy']}
        strictParsing
        placeholderText={placeholder}
        disabled={disabled}
        readOnly={readOnly}
        required={required}
        id={id}
        name={name}
        minDate={minDate}
        maxDate={maxDate}
        showMonthDropdown
        showYearDropdown
        dropdownMode="select"
        portalId={PORTAL_ID}
        popperClassName="oviaan-datepicker-popper"
        popperPlacement="bottom-start"
        wrapperClassName={resolvedWrapperClassName}
        className={className}
        customInput={
          <CustomHtmlDateInput
            size={hasWidthClass ? undefined : 11}
            style={style}
            title={title}
            aria-label={ariaLabel}
          />
        }
      />
    );
  }
);

DateInput.displayName = 'DateInput';

export default DateInput;
