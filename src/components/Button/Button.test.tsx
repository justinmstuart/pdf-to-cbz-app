import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Button from './Button';

describe('Button', () => {
  const mockOnClick = jest.fn();

  it('renders the label', () => {
    render(<Button label="Click me" onClick={mockOnClick} />);
    expect(
      screen.getByRole('button', { name: 'Click me' }),
    ).toBeInTheDocument();
  });

  it('calls onClick when clicked', async () => {
    const handleClick = jest.fn();
    render(<Button label="Save" onClick={handleClick} />);
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(handleClick).toHaveBeenCalledTimes(1);
  });

  it('is disabled when the disabled prop is set', () => {
    render(<Button label="Submit" onClick={mockOnClick} disabled />);
    expect(screen.getByRole('button', { name: 'Submit' })).toBeDisabled();
  });

  it('forwards native button props such as type, aria, and data attributes', () => {
    render(
      <Button
        label="Submit"
        type="submit"
        aria-label="Submit the file"
        aria-describedby="submit-help"
        data-testid="submit-button"
        data-action="convert"
        name="convert"
      />,
    );

    const button = screen.getByTestId('submit-button');
    expect(button).toHaveAttribute('type', 'submit');
    expect(button).toHaveAttribute('aria-label', 'Submit the file');
    expect(button).toHaveAttribute('aria-describedby', 'submit-help');
    expect(button).toHaveAttribute('data-action', 'convert');
    expect(button).toHaveAttribute('name', 'convert');
  });

  it('merges a custom className with the base and variant classes', () => {
    render(<Button label="Style" className="custom-class" />);

    const button = screen.getByRole('button', { name: 'Style' });
    expect(button).toHaveClass('custom-class');
    expect(button).toHaveClass('font-press-start');
    expect(button.className).toContain('bg-primary');
  });
});
