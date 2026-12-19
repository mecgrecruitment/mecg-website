CREATE TRIGGER rush_auth_user_profile
  AFTER INSERT OR UPDATE OF email, raw_user_meta_data ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION rush.handle_new_auth_user();
