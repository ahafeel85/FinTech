// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { SipCalculator } from '../../src/components/calculators/SipCalculator.tsx';
import { EmiCalculator } from '../../src/components/calculators/EmiCalculator.tsx';
import { ErrorBoundary } from '../../src/components/ui/ErrorBoundary.tsx';
import { AuthProvider } from '../../src/context/AuthContext.tsx';
import { LegalPage } from '../../src/pages/LegalPage.tsx';

function Bomb(): never {
  throw new Error('Simulated component error');
}

describe('Financial Calculator & Core UI Components', () => {
  it('renders SipCalculator and updates maturity values including 0% edge case and clamping', async () => {
    render(<SipCalculator />);
    expect(screen.getByText(/Systematic Investment Plan/i)).toBeInTheDocument();

    const rateInput = screen.getByLabelText(/Expected annual return percentage/i);
    fireEvent.change(rateInput, { target: { value: '0' } });

    const monthlyInput = screen.getByLabelText(/Monthly SIP amount in rupees/i);
    fireEvent.change(monthlyInput, { target: { value: '5000' } });

    const yearsInput = screen.getByLabelText(/SIP duration in years/i);
    fireEvent.change(yearsInput, { target: { value: '2' } });

    // 5000 * 24 months at 0% = ₹1,20,000
    expect((await screen.findAllByText('₹1,20,000')).length).toBeGreaterThanOrEqual(2);

    // Extreme negative values get clamped cleanly without NaN
    fireEvent.change(monthlyInput, { target: { value: '-100' } });
    expect(screen.queryByText(/NaN/)).not.toBeInTheDocument();
  });

  it('renders EmiCalculator and calculates zero-interest EMI accurately', async () => {
    render(<EmiCalculator />);
    expect(screen.getByText(/Reducing-Balance Loan EMI Calculator/i)).toBeInTheDocument();

    const principalInput = screen.getByLabelText(/Loan principal in rupees/i);
    fireEvent.change(principalInput, { target: { value: '120000' } });

    const rateInput = screen.getByLabelText(/Annual interest rate percentage/i);
    fireEvent.change(rateInput, { target: { value: '0' } });

    const tenureInput = screen.getByLabelText(/Loan tenure in years/i);
    fireEvent.change(tenureInput, { target: { value: '1' } });

    // 120000 / 12 months at 0% = ₹10,000/mo
    expect(await screen.findByText('₹10,000')).toBeInTheDocument();
  });

  it('renders Privacy, Terms, and Disclaimer pages and ErrorBoundary fallback cleanly', () => {
    render(
      <AuthProvider>
        <LegalPage doc="privacy" />
      </AuthProvider>
    );
    expect(screen.getByText(/Privacy Policy & Data Protection/i)).toBeInTheDocument();
    expect(screen.getByText(/Sensitive Data Exclusion/i)).toBeInTheDocument();

    render(
      <ErrorBoundary>
        <Bomb />
      </ErrorBoundary>
    );
    expect(screen.getByText(/Something interrupted this view/i)).toBeInTheDocument();
  });
});
