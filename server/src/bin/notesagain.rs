fn main() {
    std::process::exit(notes_again_server::cli::main(
        std::env::args().collect(),
        None,
    ));
}
