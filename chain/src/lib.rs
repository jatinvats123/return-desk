//! Return Desk devnet pilot; see exports/interface.md for the native ABI.
pub mod program;
pub mod state;
use solana_program::{
    account_info::AccountInfo, entrypoint::ProgramResult, msg,
    program_error::ProgramError, pubkey::Pubkey,
};

#[cfg(not(feature = "no-entrypoint"))]
solana_program::entrypoint!(process_instruction);

pub fn process_instruction(
    program_id: &Pubkey,
    accounts: &[AccountInfo],
    data: &[u8],
) -> ProgramResult {
    match data.split_first() {
        Some((0, rest)) if rest.is_empty() && accounts.is_empty() => {
            msg!("Return Desk v1: local runtime probe"); Ok(())
        }
        Some((1, rest)) => program::initialize(program_id, accounts, rest),
        Some((2, rest)) => program::register(program_id, accounts, rest),
        Some((3, rest)) => program::offer(program_id, accounts, rest),
        Some((4, rest)) => program::fund(program_id, accounts, rest),
        Some((5, rest)) => program::settle(program_id, accounts, rest),
        _ => Err(ProgramError::InvalidInstructionData),
    }
}
